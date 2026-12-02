import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ShoppingCart } from '@prisma/client';
import {
  districtsFor,
  wardsFor,
  regions,
  mediaUrl,
  validateCustomerPersonalizationSelection,
  type PrintingSelection,
} from '@jerseytz/domain';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { PersonalizationService } from '../personalization/personalization.service.js';
import type {
  AddCartItemDto,
  CheckoutQuoteDto,
  ConfirmCheckoutDto,
  CreateRateDto,
  DraftOrderDto,
  PrintingDto,
} from './commerce.dto.js';

export type CartOwner = { customerId?: string; guestDigest?: string };
type Tx = Prisma.TransactionClient;
type StaffScope = { locationScopeMode: string; assignedLocationCodes: string[] };
const digest = (input: unknown) =>
  createHash('sha256')
    .update(
      JSON.stringify(input, (_key, value: unknown) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
        return Object.fromEntries(
          Object.entries(value).sort(([left], [right]) => left.localeCompare(right)),
        );
      }),
    )
    .digest('hex');
const cartExpiry = () => new Date(Date.now() + 30 * 86400000);
const orderContents = {
  items: { include: { shipment: { select: { status: true } } } },
  shipments: { select: { status: true, carrier: true, tracking: true } },
  events: { orderBy: { createdAt: 'asc' } },
} as const;

@Injectable()
export class CommerceService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(InventoryService) private readonly inventory: InventoryService,
    @Inject(PersonalizationService) private readonly printing: PersonalizationService,
  ) {}

  async transact<T>(task: (tx: Tx) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.executeTransaction(task, { isolationLevel: 'Serializable' });
      } catch (error) {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          !['P2034', 'P2002'].includes(error.code)
        )
          throw error;
        if (attempt === 4)
          throw new ConflictException('The operation conflicted with another change. Retry.');
      }
    }
  }

  private owned(owner: CartOwner) {
    if (owner.customerId) return { customerId: owner.customerId };
    if (owner.guestDigest) return { customerId: null, guestDigest: owner.guestDigest };
    throw new NotFoundException('Shopping session not found.');
  }

  private async activeCart(tx: Tx, owner: CartOwner) {
    const where = { ...this.owned(owner), status: 'active' as const };
    let cart = await tx.shoppingCart.findFirst({ where });
    if (cart && cart.expiresAt <= new Date()) {
      await tx.shoppingCart.update({ where: { id: cart.id }, data: { status: 'converted' } });
      cart = null;
    }
    if (!cart) {
      cart = await tx.shoppingCart.create({
        data: { ...this.owned(owner), expiresAt: cartExpiry() },
      });
    }
    if (owner.customerId && owner.guestDigest) {
      const guest = await tx.shoppingCart.findFirst({
        where: {
          customerId: null,
          guestDigest: owner.guestDigest,
          status: 'active',
          expiresAt: { gt: new Date() },
        },
        include: { items: true },
      });
      if (guest) {
        for (const item of guest.items) {
          const key = {
            cartId: cart.id,
            variantId: item.variantId,
            configuration: item.configuration,
          };
          const existing = await tx.shoppingCartItem.findUnique({
            where: { cartId_variantId_configuration: key },
          });
          const current = await tx.shoppingCartItem.aggregate({
            where: { cartId: cart.id, variantId: item.variantId },
            _sum: { quantity: true },
          });
          const increment = Math.min(item.quantity, Math.max(0, 10 - (current._sum.quantity ?? 0)));
          if (increment) {
            if (existing)
              await tx.shoppingCartItem.update({
                where: { id: existing.id },
                data: { quantity: { increment } },
              });
            else
              await tx.shoppingCartItem.create({
                data: {
                  ...key,
                  quantity: increment,
                  observedPrice: item.observedPrice,
                  printing: item.printing ?? Prisma.DbNull,
                },
              });
          }
        }
        await tx.shoppingCart.update({
          where: { id: guest.id },
          data: { status: 'merged', guestDigest: null },
        });
        cart = await this.bump(tx, cart.id);
      }
    }
    return cart;
  }

  private bump(tx: Tx, id: string) {
    return tx.shoppingCart.update({
      where: { id },
      data: { version: { increment: 1 }, expiresAt: cartExpiry() },
    });
  }

  private normalizePrinting(
    config: Parameters<PersonalizationService['toPublicPersonalizationConfig']>[0],
    eligible: boolean,
    input?: PrintingDto,
  ) {
    const result = validateCustomerPersonalizationSelection(
      eligible ? this.printing.toPublicPersonalizationConfig(config) : null,
      input ?? { mode: 'none' },
    );
    return result;
  }

  private async view(tx: Tx, cart: ShoppingCart) {
    const rows = await tx.shoppingCartItem.findMany({
      where: { cartId: cart.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: {
        variant: {
          include: {
            product: {
              include: {
                personalization: true,
                media: {
                  where: { mediaAsset: { status: 'ready' } },
                  orderBy: { position: 'asc' },
                  take: 1,
                },
              },
            },
            balances: {
              where: { verified: true, location: { active: true, fulfillmentEligible: true } },
            },
          },
        },
      },
    });
    const items = rows.map(row => {
      const { variant } = row;
      const { product } = variant;
      const printing = this.normalizePrinting(
        product.personalization,
        variant.personalizationEligible,
        (row.printing ?? undefined) as PrintingDto | undefined,
      );
      const unitPrice = variant.priceOverrideTzs ?? product.basePriceTzs;
      const stock = Math.max(
        0,
        ...variant.balances.map(b => b.onHand - b.reserved - b.unavailable),
      );
      const quantity = rows.reduce(
        (sum, item) => (item.variantId === row.variantId ? sum + item.quantity : sum),
        0,
      );
      const issues: string[] = [];
      if (product.status !== 'active' || !product.visible || !variant.active)
        issues.push('Unavailable product');
      if (!variant.tracked || stock < quantity) issues.push('Insufficient verified stock');
      if (!printing.valid) issues.push(...printing.errors);
      return {
        id: row.id,
        productId: product.id,
        variantId: row.variantId,
        slug: product.slug,
        name: product.name,
        size: variant.size,
        sku: variant.sku,
        edition: product.edition,
        editionId: 'standard',
        currency: 'TZS' as const,
        ...(product.media[0] ? { image: mediaUrl({ key: product.media[0].mediaKey }) } : {}),
        unitPrice,
        quantity: row.quantity,
        inventory: Math.min(10, stock),
        personalization: printing.normalized,
        priceChanged: row.observedPrice !== unitPrice + (printing.normalized?.fee ?? 0),
        issues,
      };
    });
    const subtotalTzs = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const printingTzs = items.reduce(
      (sum, item) => sum + (item.personalization?.fee ?? 0) * item.quantity,
      0,
    );
    return {
      id: cart.id,
      version: cart.version,
      items,
      subtotalTzs,
      printingTzs,
      currency: 'TZS' as const,
    };
  }

  readCart(owner: CartOwner) {
    return this.transact(async tx => this.view(tx, await this.activeCart(tx, owner)));
  }

  addItem(owner: CartOwner, input: AddCartItemDto) {
    return this.transact(async tx => this.appendItem(tx, await this.activeCart(tx, owner), input));
  }

  private async appendItem(tx: Tx, cart: ShoppingCart, input: AddCartItemDto) {
    const variant = await tx.productVariant.findUnique({
      where: { id: input.variantId },
      include: { product: { include: { personalization: true } } },
    });
    if (
      !variant?.active ||
      variant.product.status !== 'active' ||
      !variant.product.visible ||
      !variant.tracked
    )
      throw new NotFoundException('Jersey variant is unavailable.');
    const printing = this.normalizePrinting(
      variant.product.personalization,
      variant.personalizationEligible,
      input.printing,
    );
    if (!printing.valid) throw new BadRequestException(printing.errors.join(' '));
    const count = await tx.shoppingCartItem.count({ where: { cartId: cart.id } });

    await this.checkQuantity(tx, cart.id, variant.id, input.quantity);
    const normalized = printing.normalized;
    const key = {
      cartId: cart.id,
      variantId: variant.id,
      configuration: digest(
        normalized && { mode: normalized.mode, name: normalized.name, number: normalized.number },
      ),
    };
    if (
      count >= 40 &&
      !(await tx.shoppingCartItem.findUnique({ where: { cartId_variantId_configuration: key } }))
    )
      throw new ConflictException('A bag can contain up to 40 lines.');
    const observedPrice =
      (variant.priceOverrideTzs ?? variant.product.basePriceTzs) + (normalized?.fee ?? 0);
    await tx.shoppingCartItem.upsert({
      where: { cartId_variantId_configuration: key },
      create: {
        ...key,
        quantity: input.quantity,
        observedPrice,
        printing: normalized ?? Prisma.DbNull,
      },
      update: { quantity: { increment: input.quantity }, observedPrice },
    });
    return this.view(tx, await this.bump(tx, cart.id));
  }

  updateItem(owner: CartOwner, id: string, quantity?: number, printing?: PrintingDto | null) {
    return this.transact(async tx => {
      const cart = await this.activeCart(tx, owner);
      const line = await tx.shoppingCartItem.findFirst({ where: { id, cartId: cart.id } });
      if (!line) throw new NotFoundException('Cart item not found.');
      if (quantity === undefined) await tx.shoppingCartItem.delete({ where: { id } });
      else {
        await this.checkQuantity(tx, cart.id, line.variantId, quantity, id);
        if (printing !== undefined) {
          const variant = await tx.productVariant.findUniqueOrThrow({
            where: { id: line.variantId },
            include: { product: { include: { personalization: true } } },
          });
          const normalized = this.normalizePrinting(
            variant.product.personalization,
            variant.personalizationEligible,
            printing ?? undefined,
          );
          if (!normalized.valid) throw new BadRequestException(normalized.errors.join(' '));
          const choice = normalized.normalized;
          const configuration = digest(
            choice && { mode: choice.mode, name: choice.name, number: choice.number },
          );
          const matching = await tx.shoppingCartItem.findUnique({
            where: {
              cartId_variantId_configuration: {
                cartId: cart.id,
                variantId: line.variantId,
                configuration,
              },
            },
          });
          if (matching && matching.id !== id) await tx.shoppingCartItem.delete({ where: { id } });
          await tx.shoppingCartItem.update({
            where: { id: matching?.id ?? id },
            data: {
              quantity: matching && matching.id !== id ? matching.quantity + quantity : quantity,
              printing: choice ?? Prisma.DbNull,
              configuration,
              observedPrice:
                (variant.priceOverrideTzs ?? variant.product.basePriceTzs) + (choice?.fee ?? 0),
            },
          });
        } else await tx.shoppingCartItem.update({ where: { id }, data: { quantity } });
      }
      return this.view(tx, await this.bump(tx, cart.id));
    });
  }

  private async checkQuantity(
    tx: Tx,
    cartId: string,
    variantId: string,
    quantity: number,
    except?: string,
  ) {
    const total = await tx.shoppingCartItem.aggregate({
      where: { cartId, variantId, ...(except ? { id: { not: except } } : {}) },
      _sum: { quantity: true },
    });
    if ((total._sum.quantity ?? 0) + quantity > 10)
      throw new ConflictException('Maximum 10 units per jersey variant.');
  }

  async wishlist(customerId: string) {
    return (
      await this.prisma.customerWishlistItem.findMany({
        where: { customerId, product: { status: 'active', visible: true } },
        orderBy: { createdAt: 'desc' },
        take: 250,
      })
    ).map(item => item.productId);
  }

  async setWish(customerId: string, productId: string, saved: boolean) {
    if (saved) {
      const product = await this.prisma.product.findFirst({
        where: { id: productId, status: 'active', visible: true },
      });
      if (!product) throw new NotFoundException('Product not found.');
      await this.prisma.customerWishlistItem.upsert({
        where: { customerId_productId: { customerId, productId } },
        create: { customerId, productId },
        update: {},
      });
    } else await this.prisma.customerWishlistItem.deleteMany({ where: { customerId, productId } });
    return this.wishlist(customerId);
  }

  createCheckout(owner: CartOwner) {
    return this.transact(async tx => {
      const cart = await this.activeCart(tx, owner);
      if (!(await tx.shoppingCartItem.count({ where: { cartId: cart.id } })))
        throw new BadRequestException('Add a jersey to your bag.');
      const existing = await tx.commerceCheckout.findFirst({
        where: {
          cartId: cart.id,
          cartVersion: cart.version,
          expiresAt: { gt: new Date() },
          order: { is: null },
        },
        orderBy: { expiresAt: 'desc' },
      });
      const row =
        existing ??
        (await tx.commerceCheckout.create({
          data: {
            cartId: cart.id,
            cartVersion: cart.version,
            expiresAt: new Date(Date.now() + 3600000),
          },
        }));
      return { id: row.id, version: row.version, expiresAt: row.expiresAt };
    });
  }

  private async checkout(tx: Tx, owner: CartOwner, id: string) {
    const where =
      owner.customerId && owner.guestDigest
        ? { OR: [this.owned(owner), this.owned({ guestDigest: owner.guestDigest })] }
        : this.owned(owner);
    const row = await tx.commerceCheckout.findFirst({
      where: { id, cart: where },
      include: { cart: true, order: { include: orderContents } },
    });
    if (!row) throw new NotFoundException('Checkout not found.');
    return row;
  }

  private assertCheckout(row: Awaited<ReturnType<CommerceService['checkout']>>, version: number) {
    if (
      row.order ||
      row.version !== version ||
      row.expiresAt <= new Date() ||
      row.cart.status !== 'active' ||
      row.cartVersion !== row.cart.version
    )
      throw new ConflictException(
        'Checkout has changed or expired. Reload your bag before continuing.',
      );
  }

  private validateDestination(region: string, district: string, ward?: string) {
    if (
      !regions.some(place => place.id === region) ||
      (district && !districtsFor(region).some(place => place.id === district)) ||
      (ward !== undefined &&
        wardsFor(region, district).length > 0 &&
        !wardsFor(region, district).some(place => place.id === ward))
    ) {
      throw new BadRequestException('Select a valid Tanzanian region, district and ward.');
    }
  }

  async deliveryOptions(region: string, district: string) {
    if (region) this.validateDestination(region, district);
    const [rates, pickup] = await Promise.all([
      this.prisma.commerceDeliveryRate.findMany({
        where: { active: true, region, OR: [{ district }, { district: '' }] },
        orderBy: [{ district: 'desc' }, { amountTzs: 'asc' }],
      }),
      this.prisma.inventoryLocation.findMany({
        where: { active: true, pickupEligible: true, fulfillmentEligible: true },
        select: { id: true, name: true, street: true },
      }),
    ]);
    return { rates, pickup };
  }

  async adminDraftOptions(staff: StaffScope) {
    const [variants, rates, pickups] = await Promise.all([
      this.prisma.productVariant.findMany({
        where: { active: true, tracked: true, product: { status: 'active', visible: true } },
        select: { id: true, sku: true, size: true, product: { select: { name: true } } },
        orderBy: { sku: 'asc' },
        take: 500,
      }),
      this.prisma.commerceDeliveryRate.findMany({ where: { active: true }, take: 250 }),
      this.prisma.inventoryLocation.findMany({
        where: {
          active: true,
          pickupEligible: true,
          fulfillmentEligible: true,
          ...this.locationFilter(staff),
        },
        select: { id: true, name: true },
      }),
    ]);
    return {
      variants: variants.map(({ product, ...variant }) => ({ ...variant, name: product.name })),
      rates,
      pickups,
    };
  }

  listRates() {
    return this.prisma.commerceDeliveryRate.findMany({
      orderBy: [{ region: 'asc' }, { district: 'asc' }, { name: 'asc' }],
      take: 250,
    });
  }

  saveRate(input: CreateRateDto) {
    const district = input.district ?? '';
    this.validateDestination(input.region, district);
    const key = { region: input.region, district, name: input.name.trim() };
    return this.prisma.commerceDeliveryRate.upsert({
      where: { region_district_name: key },
      create: { ...key, amountTzs: input.amountTzs },
      update: { amountTzs: input.amountTzs, active: true },
    });
  }

  private async commercialQuote(
    tx: Tx,
    cart: ShoppingCart,
    selection: Pick<CheckoutQuoteDto, 'destination' | 'rateId' | 'pickupId'>,
  ) {
    const view = await this.view(tx, cart);
    if (!view.items.length || view.items.some(item => item.issues.length))
      throw new ConflictException('Resolve unavailable or invalid items before checkout.');
    const { pickupId, rateId } = selection;
    let destination: Prisma.InputJsonValue;
    let fee = 0;
    let method: string;
    if (pickupId && !rateId && !selection.destination) {
      const pickup = await tx.inventoryLocation.findFirst({
        where: { id: pickupId, active: true, pickupEligible: true, fulfillmentEligible: true },
      });
      if (!pickup) throw new BadRequestException('Pickup location is unavailable.');
      destination = { pickupId, name: pickup.name, street: pickup.street };
      method = pickup.name;
    } else {
      if (!rateId || pickupId || !selection.destination)
        throw new BadRequestException('Choose delivery or store pickup.');
      const address = selection.destination;
      this.validateDestination(address.region, address.district, address.ward);
      const rate = await tx.commerceDeliveryRate.findFirst({
        where: {
          id: rateId,
          active: true,
          region: address.region,
          district: { in: ['', address.district] },
        },
      });
      if (!rate) throw new ConflictException('Delivery option has changed.');
      destination = { ...address };
      fee = rate.amountTzs;
      method = rate.name;
    }
    const locations = await tx.inventoryLocation.findMany({
      where: { active: true, fulfillmentEligible: true, ...(pickupId ? { id: pickupId } : {}) },
      orderBy: [{ isDefault: 'desc' }, { code: 'asc' }],
      include: {
        balances: {
          where: { verified: true, variantId: { in: view.items.map(item => item.variantId) } },
        },
      },
    });
    const demand = new Map<string, number>();
    for (const item of view.items)
      demand.set(item.variantId, (demand.get(item.variantId) ?? 0) + item.quantity);
    const location = locations.find(loc =>
      [...demand].every(([id, count]) =>
        loc.balances.some(
          b => b.variantId === id && b.onHand - b.reserved - b.unavailable >= count,
        ),
      ),
    );
    if (!location) throw new ConflictException('A fulfillment location cannot cover this bag.');
    const totalTzs = view.subtotalTzs + view.printingTzs + fee;
    if (totalTzs > 2147483647)
      throw new BadRequestException('Bag total exceeds the supported limit.');
    const quoteDigest = digest([
      cart.version,
      method,
      fee,
      destination,
      view.items.map(item => [item.id, item.quantity, item.unitPrice, item.personalization]),
    ]);
    return {
      view,
      locationId: location.id,
      destination,
      totalTzs,
      deliveryTzs: fee,
      method,
      quoteDigest,
    };
  }

  quote(owner: CartOwner, id: string, input: CheckoutQuoteDto) {
    return this.transact(async tx => {
      const row = await this.checkout(tx, owner, id);
      this.assertCheckout(row, input.version);
      const quote = await this.commercialQuote(tx, row.cart, input);
      const saved = await tx.commerceCheckout.update({
        where: { id },
        data: {
          version: { increment: 1 },
          quoteDigest: quote.quoteDigest,
          quoteExpiresAt: new Date(Date.now() + 900000),
          destination: input.destination ? { ...input.destination } : Prisma.DbNull,
          pickupId: input.pickupId ?? null,
          rateId: input.rateId ?? null,
        },
      });
      return {
        id,
        version: saved.version,
        subtotalTzs: quote.view.subtotalTzs,
        printingTzs: quote.view.printingTzs,
        deliveryTzs: quote.deliveryTzs,
        totalTzs: quote.totalTzs,
        expiresAt: saved.quoteExpiresAt,
        currency: 'TZS',
      };
    });
  }

  confirm(
    owner: CartOwner,
    id: string,
    key: string,
    input: ConfirmCheckoutDto,
    txOverride?: Tx,
    draft?: { id: string; customerId: string | null; staff: StaffScope },
  ) {
    if (!key || !/^[A-Za-z0-9_.:-]{16,128}$/.test(key))
      throw new BadRequestException('A valid Idempotency-Key is required.');
    if (!input.contact) throw new BadRequestException('Checkout contact is required.');
    const contact = {
      name: input.contact.name.trim(),
      email: input.contact.email.trim().toLowerCase(),
      phone: input.contact.phone.startsWith('0')
        ? '+255' + input.contact.phone.slice(1)
        : input.contact.phone,
    };
    const requestDigest = digest([input.version, contact]);
    const requestKey = digest(key);
    const execute = async (tx: Tx) => {
      const row = await this.checkout(tx, owner, id);
      if (row.order) {
        if (row.order.requestKey !== requestKey || row.order.requestDigest !== requestDigest)
          throw new ConflictException('Checkout has already been converted.');
        return this.publicOrder(row.order);
      }
      this.assertCheckout(row, input.version);
      if (!row.quoteExpiresAt || row.quoteExpiresAt <= new Date())
        throw new ConflictException('Delivery quote has expired.');
      const quote = await this.commercialQuote(tx, row.cart, {
        destination: (row.destination ?? undefined) as CheckoutQuoteDto['destination'],
        pickupId: row.pickupId ?? undefined,
        rateId: row.rateId ?? undefined,
      });
      if (quote.quoteDigest !== row.quoteDigest)
        throw new ConflictException('Price or delivery has changed. Refresh the quotation.');
      if (
        draft &&
        !(await tx.inventoryLocation.findFirst({
          where: { id: quote.locationId, ...this.locationFilter(draft.staff) },
        }))
      )
        throw new NotFoundException('No fulfillment location is available in your scope.');
      const orderId = randomUUID();
      const reference = 'JTZ-' + orderId.replaceAll('-', '').slice(0, 20).toUpperCase();
      const configured = Number(process.env.COMMERCE_PENDING_MINUTES ?? 30);
      const holdMinutes =
        Number.isSafeInteger(configured) && configured >= 1 && configured <= 1440 ? configured : 30;
      const expiresAt = new Date(Date.now() + holdMinutes * 60_000);
      const order = await tx.commerceOrder.create({
        data: {
          id: orderId,
          reference,
          checkoutId: id,
          customerId: draft ? draft.customerId : owner.customerId,
          locationId: quote.locationId,
          contact,
          destination: quote.destination,
          requestKey,
          requestDigest,
          expiresAt,
          subtotalTzs: quote.view.subtotalTzs,
          printingTzs: quote.view.printingTzs,
          deliveryTzs: quote.deliveryTzs,
          totalTzs: quote.totalTzs,
          deliveryMethod: quote.method,
        },
      });
      for (const item of [...quote.view.items].sort((a, b) =>
        a.variantId.localeCompare(b.variantId),
      )) {
        const reservation = await this.inventory.reserve(
          { key: 'commerce:' + orderId + ':' + item.id },
          {
            externalRef: reference,
            expiresAt,
            items: [
              { variantId: item.variantId, quantity: item.quantity, locationId: quote.locationId },
            ],
          },
          tx,
        );
        await tx.commerceOrderItem.create({
          data: {
            orderId,
            reservationId: reservation.id,
            variantId: item.variantId,
            title: item.name,
            slug: item.slug,
            sku: item.sku,
            size: item.size,
            edition: item.edition,
            image: item.image,
            quantity: item.quantity,
            unitPriceTzs: item.unitPrice,
            unitPrintingTzs: item.personalization?.fee ?? 0,
            printing: item.personalization ?? Prisma.DbNull,
          },
        });
      }
      if (draft) await tx.commerceDraftOrder.update({ where: { id: draft.id }, data: { orderId } });
      await this.event(tx, orderId, 'OrderCreated');
      await tx.shoppingCart.update({ where: { id: row.cartId }, data: { status: 'converted' } });
      return this.publicOrder(
        await tx.commerceOrder.findUniqueOrThrow({
          where: { id: order.id },
          include: orderContents,
        }),
      );
    };
    return txOverride ? execute(txOverride) : this.transact(execute);
  }

  private locationFilter(staff: StaffScope): Prisma.InventoryLocationWhereInput {
    return staff.locationScopeMode === 'all'
      ? {}
      : {
          code: { in: staff.locationScopeMode === 'selected' ? staff.assignedLocationCodes : [] },
        };
  }

  listDrafts(staffId: string) {
    return this.prisma.commerceDraftOrder.findMany({
      where: { ownerStaffId: staffId, archivedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  saveDraft(staffId: string, input: DraftOrderDto, id?: string) {
    if (!input.contact || !input.selection)
      throw new BadRequestException('Contact and delivery selection are required.');
    return this.transact(async tx => {
      const previous = id
        ? await tx.commerceDraftOrder.findFirst({
            where: { id, ownerStaffId: staffId, archivedAt: null, orderId: null },
          })
        : null;
      if (id && !previous) throw new NotFoundException('Draft not found.');
      if (input.customerId && !(await tx.customer.findUnique({ where: { id: input.customerId } })))
        throw new NotFoundException('Customer not found.');
      const cart = previous
        ? await tx.shoppingCart.findUniqueOrThrow({ where: { id: previous.cartId } })
        : await tx.shoppingCart.create({ data: { expiresAt: cartExpiry() } });
      if (previous) await tx.shoppingCartItem.deleteMany({ where: { cartId: cart.id } });
      for (const item of input.items) await this.appendItem(tx, cart, item);
      const data = {
        customerId: input.customerId ?? null,
        source: input.source,
        contact: { ...input.contact },
        selection: JSON.parse(JSON.stringify(input.selection)) as Prisma.InputJsonValue,
      };
      return previous
        ? tx.commerceDraftOrder.update({ where: { id: previous.id }, data })
        : tx.commerceDraftOrder.create({
            data: { ...data, ownerStaffId: staffId, cartId: cart.id },
          });
    });
  }

  convertDraft(staff: StaffScope & { id: string }, id: string, key: string) {
    return this.transact(async tx => {
      const draft = await tx.commerceDraftOrder.findFirst({
        where: { id, ownerStaffId: staff.id, archivedAt: null },
      });
      if (!draft) throw new NotFoundException('Draft not found.');
      if (draft.orderId) {
        const previous = await tx.commerceOrder.findUniqueOrThrow({
          where: { id: draft.orderId },
          include: orderContents,
        });
        if (previous.requestKey !== digest(key))
          throw new ConflictException('Draft has already been converted.');
        return this.publicOrder(previous);
      }
      const owner = { guestDigest: digest(['staff-draft', draft.id, staff.id]) };
      const cart = await tx.shoppingCart.update({
        where: { id: draft.cartId },
        data: { guestDigest: owner.guestDigest },
      });
      const selection = draft.selection as unknown as CheckoutQuoteDto;
      const quoted = await this.commercialQuote(tx, cart, selection);
      const row = await tx.commerceCheckout.create({
        data: {
          cartId: cart.id,
          cartVersion: cart.version,
          expiresAt: new Date(Date.now() + 900000),
          quoteExpiresAt: new Date(Date.now() + 900000),
          quoteDigest: quoted.quoteDigest,
          destination: selection.destination ? { ...selection.destination } : Prisma.DbNull,
          pickupId: selection.pickupId,
          rateId: selection.rateId,
        },
      });
      const order = await this.confirm(
        owner,
        row.id,
        key,
        {
          version: row.version,
          contact: draft.contact as unknown as ConfirmCheckoutDto['contact'],
        },
        tx,
        { id: draft.id, customerId: draft.customerId, staff },
      );
      await tx.shoppingCart.update({ where: { id: cart.id }, data: { guestDigest: null } });
      return order;
    });
  }

  async archiveDraft(staffId: string, id: string) {
    const result = await this.prisma.commerceDraftOrder.updateMany({
      where: { id, ownerStaffId: staffId, orderId: null, archivedAt: null },
      data: { archivedAt: new Date() },
    });
    if (!result.count) throw new NotFoundException('Draft not found.');
    return { id };
  }

  async event(tx: Tx, orderId: string, kind: string, actorId?: string) {
    await tx.commerceOrderEvent.create({ data: { orderId, kind, actorId } });
    await tx.commerceOutboxEvent.create({
      data: { aggregateId: orderId, kind, payload: { orderId } },
    });
  }

  private publicOrder(order: Prisma.CommerceOrderGetPayload<{ include: typeof orderContents }>) {
    return {
      id: order.id,
      reference: order.reference,
      status: order.status,
      paymentState: order.paymentState,
      currency: order.currency,
      subtotalTzs: order.subtotalTzs,
      printingTzs: order.printingTzs,
      deliveryTzs: order.deliveryTzs,
      totalTzs: order.totalTzs,
      deliveryMethod: order.deliveryMethod,
      createdAt: order.createdAt,
      expiresAt: order.expiresAt,
      shipments: order.shipments,
      items: order.items.map(
        ({
          id,
          title,
          slug,
          size,
          edition,
          image,
          quantity,
          variantId,
          shipment,
          unitPriceTzs,
          unitPrintingTzs,
          printing,
        }) => ({
          id,
          title,
          slug,
          size,
          edition,
          image,
          quantity,
          variantId,
          delivered: shipment?.status === 'delivered',
          unitPriceTzs,
          unitPrintingTzs,
          printing: printing as PrintingSelection | null,
        }),
      ),
      timeline: order.events
        .filter(event => event.public)
        .map(({ kind, createdAt }) => ({ kind, createdAt })),
    };
  }

  async customerOrders(customerId: string) {
    const rows = await this.prisma.commerceOrder.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: orderContents,
    });
    return rows.map(row => this.publicOrder(row));
  }

  async ownedOrder(owner: CartOwner, id: string) {
    const where = owner.customerId
      ? { customerId: owner.customerId }
      : {
          customerId: null,
          checkout: { cart: { ...this.owned(owner), expiresAt: { gt: new Date() } } },
        };
    const row = await this.prisma.commerceOrder.findFirst({
      where: { ...where, ...(/^[0-9a-f-]{36}$/i.test(id) ? { id } : { reference: id }) },
      include: orderContents,
    });
    if (!row) throw new NotFoundException('Order not found.');
    return this.publicOrder(row);
  }

  scope(staff: StaffScope) {
    return staff.locationScopeMode === 'all'
      ? {}
      : {
          location: {
            code: { in: staff.locationScopeMode === 'selected' ? staff.assignedLocationCodes : [] },
          },
        };
  }

  adminOrders(staff: StaffScope) {
    return this.prisma.commerceOrder.findMany({
      where: this.scope(staff),
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { ...orderContents, location: { select: { name: true, code: true } } },
    });
  }

  adminOrder(staff: StaffScope, id: string) {
    return this.prisma.commerceOrder.findFirst({
      where: { ...this.scope(staff), id },
      select: {
        id: true,
        reference: true,
        createdAt: true,
        status: true,
        paymentState: true,
        paymentReference: true,
        subtotalTzs: true,
        printingTzs: true,
        deliveryTzs: true,
        totalTzs: true,
        deliveryMethod: true,
        contact: true,
        customerId: true,
        destination: true,
        location: { select: { name: true } },
        draft: { select: { id: true } },
        items: {
          select: {
            id: true,
            title: true,
            size: true,
            sku: true,
            edition: true,
            image: true,
            quantity: true,
            unitPriceTzs: true,
            unitPrintingTzs: true,
            printing: true,
            shipmentId: true,
            shipment: { select: { status: true } },
            reservation: { select: { status: true, expiresAt: true } },
            printingJob: { select: { id: true, status: true } },
          },
        },
        shipments: { select: { id: true, status: true, carrier: true, tracking: true } },
        events: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, kind: true, createdAt: true, public: true },
        },
      },
    });
  }

  cancel(id: string, principal: { customerId: string } | { staff: StaffScope & { id: string } }) {
    const scope =
      'staff' in principal ? this.scope(principal.staff) : { customerId: principal.customerId };
    return this.terminate(
      id,
      'cancelled',
      scope,
      'staff' in principal ? principal.staff.id : undefined,
    );
  }

  private terminate(
    id: string,
    status: 'cancelled' | 'expired',
    scope: Prisma.CommerceOrderWhereInput,
    actorId?: string,
  ) {
    return this.transact(async tx => {
      const order = await tx.commerceOrder.findFirst({
        where: { id, ...scope },
        include: orderContents,
      });
      if (!order) throw new NotFoundException('Order not found.');
      if (order.status === status) return this.publicOrder(order);
      if (
        order.status !== 'pending_payment' ||
        order.paymentState !== 'unpaid' ||
        (status === 'expired' && order.expiresAt > new Date())
      )
        throw new ConflictException('Order cannot be closed in its current state.');
      await tx.commerceOrder.update({ where: { id }, data: { status } });
      for (const item of [...order.items].sort((a, b) => a.variantId.localeCompare(b.variantId))) {
        await this.inventory.resolveReservation(
          { key: status + ':' + id },
          item.reservationId,
          status === 'expired' ? 'expired' : 'released',
          tx,
        );
      }
      await this.event(tx, id, status === 'expired' ? 'OrderExpired' : 'OrderCancelled', actorId);
      return this.publicOrder(
        await tx.commerceOrder.findUniqueOrThrow({ where: { id }, include: orderContents }),
      );
    });
  }

  async expireOrders() {
    const rows = await this.prisma.commerceOrder.findMany({
      where: { status: 'pending_payment', paymentState: 'unpaid', expiresAt: { lte: new Date() } },
      orderBy: { expiresAt: 'asc' },
      take: 50,
      select: { id: true },
    });
    for (const { id } of rows) {
      try {
        await this.terminate(id, 'expired', {});
      } catch (error) {
        if (!(error instanceof ConflictException)) throw error;
      }
    }
  }
}
