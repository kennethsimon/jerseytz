import { createHash, randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import type {
  ConfigureInventoryVariantsDto,
  CountProgressDto,
  CreateLocationDto,
  InventoryPolicyDto,
  UpdateLocationDto,
} from './inventory.dto.js';
import type { InventoryBalance, Prisma } from '@prisma/client';
import {
  computeAdjustmentOutcome,
  computeAvailableStock,
  evaluateLocationScopeAccess,
  validateReservationTransition,
  validateTransferTransition,
  type GranularPermission,
  type InventoryAdjustmentOperation,
} from '@jerseytz/domain';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { SecurityAuditService } from '../security-audit/security-audit.service.js';
import type { ResolvedAuthenticatedStaff } from '../sessions/staff-session.service.js';

type Staff = ResolvedAuthenticatedStaff['staff'];
type Actor = Pick<Staff, 'id' | 'fullName' | 'locationScopeMode' | 'assignedLocationCodes'>;
type Tx = Prisma.TransactionClient;
type Quantities = Pick<InventoryBalance, 'onHand' | 'reserved' | 'unavailable' | 'incoming'>;
type Line = { variantId: string; quantity: number };
type Operation = { key: string; actor?: Actor; requestId?: string };
type ReservationLine = Line & { locationId: string };
const zero = { onHand: 0, reserved: 0, unavailable: 0, incoming: 0 };
const reference = (prefix: string) => `${prefix}-${randomUUID()}`;
const available = (balance: Quantities) =>
  computeAvailableStock(balance.onHand, balance.reserved, balance.unavailable);

@Injectable()
export class InventoryService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  private scope(actor: Actor): Prisma.InventoryLocationWhereInput {
    return actor.locationScopeMode === 'all'
      ? {}
      : {
          code: { in: actor.locationScopeMode === 'none' ? [] : actor.assignedLocationCodes },
        };
  }

  private async location(tx: Tx, id: string, actor?: Actor, active = true) {
    const row = await tx.inventoryLocation.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Location not found.');
    if (
      actor &&
      !evaluateLocationScopeAccess(
        { mode: actor.locationScopeMode, assignedLocationIds: actor.assignedLocationCodes },
        row.code,
      )
    ) {
      throw new ForbiddenException('Location is outside your assigned scope.');
    }
    if (active && !row.active) throw new ConflictException('Location is inactive.');
    return row;
  }

  private async transact<T>(task: (tx: Tx) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.$transaction(task, { isolationLevel: 'Serializable' });
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code !== 'P2034' && code !== 'P2002') throw error;
        if (attempt >= 4)
          throw new ConflictException(
            'Concurrent inventory change. Retry with the same operation key.',
          );
        await new Promise(resolve => setTimeout(resolve, 10 * (attempt + 1)));
      }
    }
  }

  private key(context: Operation, operation: string, resource: string) {
    return createHash('sha256')
      .update(JSON.stringify([context.actor?.id ?? 'system', operation, resource, context.key]))
      .digest('hex');
  }

  private auditEvent(tx: Tx, context: Operation, type: string, id: string) {
    return this.audit.record(
      {
        eventType: `inventory.${type}`,
        category: 'inventory',
        outcome: 'success',
        targetType: 'inventory',
        actorType: context.actor ? 'staff' : 'system',
        actorStaffId: context.actor?.id,
        actorLabel: context.actor?.fullName ?? 'System',
        requestId: context.requestId,
        targetId: id,
        description: `Inventory operation ${type}.`,
      },
      tx,
    );
  }

  private async balance(tx: Tx, variantId: string, locationId: string, requireActive = true) {
    const variant = await tx.productVariant.findUnique({ where: { id: variantId } });
    if (!variant) throw new NotFoundException('Variant not found.');
    if (requireActive && (!variant.active || !variant.tracked))
      throw new ConflictException('Variant is inactive or inventory tracking is disabled.');
    return tx.inventoryBalance.findUnique({
      where: { variantId_locationId: { variantId, locationId } },
    });
  }

  private async record(
    tx: Tx,
    context: Operation,
    line: { variantId: string; locationId: string },
    before: InventoryBalance | null,
    next: Quantities,
    type: string,
    ref: string,
    options: {
      verify?: boolean;
      key?: string;
      reason?: string;
      notes?: string;
      externalRef?: string;
    } = {},
  ) {
    if (
      Object.values(next).some(
        value => !Number.isInteger(value) || value < 0 || value > 2_147_483_647,
      ) ||
      next.reserved + next.unavailable > next.onHand
    )
      throw new ConflictException(
        'Stock quantity exceeds the supported range or violates balance invariants.',
      );
    const old = before ?? zero;
    const verified = options.verify ?? before?.verified ?? false;
    if (before)
      await tx.inventoryBalance.update({
        where: { id: before.id },
        data: { ...next, verified, version: { increment: 1 } },
      });
    else await tx.inventoryBalance.create({ data: { ...line, ...next, verified } });
    return tx.inventoryMovement.create({
      data: {
        ...line,
        reference: reference('MOV'),
        idempotencyKey: options.key,
        movementType: type,
        delta: next.onHand - old.onHand,
        previousOnHand: old.onHand,
        newOnHand: next.onHand,
        previousReserved: old.reserved,
        newReserved: next.reserved,
        previousUnavailable: old.unavailable,
        newUnavailable: next.unavailable,
        previousAvailable: available(old),
        newAvailable: available(next),
        referenceType: type.split('.')[0],
        referenceId: ref,
        reason: options.reason ?? type,
        notes: options.notes,
        externalRef: options.externalRef,
        actorStaffId: context.actor?.id,
        actorLabel: context.actor?.fullName ?? 'System',
        requestId: context.requestId,
      },
    });
  }

  listLocations(actor: Actor) {
    return this.prisma.inventoryLocation.findMany({
      where: this.scope(actor),
      orderBy: { code: 'asc' },
      take: 100,
    });
  }

  async createLocation(actor: Actor, input: CreateLocationDto) {
    if (actor.locationScopeMode !== 'all')
      throw new ForbiddenException('Creating locations requires all-location scope.');
    return this.transact(async tx => {
      if (await tx.inventoryLocation.findUnique({ where: { code: input.code } }))
        throw new ConflictException('Location code already exists.');
      if (input.isDefault) {
        if (input.active === false || input.fulfillmentEligible === false)
          throw new BadRequestException(
            'The default location must be active and eligible for fulfillment.',
          );
        await tx.inventoryLocation.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      }
      const row = await tx.inventoryLocation.create({ data: { ...input, id: randomUUID() } });
      await this.auditEvent(tx, { key: row.id, actor }, 'location_created', row.id);
      return row;
    });
  }

  async updateLocation(actor: Actor, id: string, input: UpdateLocationDto) {
    return this.transact(async tx => {
      const current = await this.location(tx, id, actor, false);
      if (input.code !== undefined && input.code !== current.code)
        throw new ConflictException(
          'Location codes are permanent because staff access is tied to them.',
        );
      if (
        input.isDefault !== undefined &&
        input.isDefault !== current.isDefault &&
        actor.locationScopeMode !== 'all'
      )
        throw new ForbiddenException('Changing the default location requires all-location scope.');
      const nextDefault = input.isDefault ?? current.isDefault;
      if (
        nextDefault &&
        (!(input.active ?? current.active) ||
          !(input.fulfillmentEligible ?? current.fulfillmentEligible))
      )
        throw new BadRequestException(
          'The default location must be active and eligible for fulfillment.',
        );
      if (nextDefault && !current.isDefault)
        await tx.inventoryLocation.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      if (input.active === false) {
        const balance = await tx.inventoryBalance.findFirst({
          where: { locationId: id, OR: [{ onHand: { gt: 0 } }, { incoming: { gt: 0 } }] },
        });
        if (balance)
          throw new ConflictException(
            'Resolve stock and inbound transfers before deactivating a location.',
          );
      }
      const row = await tx.inventoryLocation.update({
        where: { id },
        data: {
          ...input,
          ...(input.active !== undefined && { archivedAt: input.active ? null : new Date() }),
        },
      });
      await this.auditEvent(tx, { key: id, actor }, 'location_updated', id);
      return row;
    });
  }

  async readPolicy() {
    const policy = await this.prisma.inventoryStorePolicy.findUnique({ where: { id: 'default' } });
    return (
      policy ?? {
        defaultLowStockThreshold: 4,
        defaultReorderQuantity: 10,
        outOfStockBehavior: 'show-disabled',
        showIncoming: true,
        showUnavailable: true,
      }
    );
  }

  async updatePolicy(actor: Actor, input: InventoryPolicyDto) {
    if (actor.locationScopeMode !== 'all')
      throw new ForbiddenException('Changing inventory policy requires all-location scope.');
    return this.transact(async tx => {
      const result = await tx.inventoryStorePolicy.upsert({
        where: { id: 'default' },
        create: input,
        update: input,
      });
      await this.auditEvent(tx, { key: result.id, actor }, 'policy_updated', result.id);
      return result;
    });
  }

  async configureVariants(actor: Actor, input: ConfigureInventoryVariantsDto) {
    if (actor.locationScopeMode !== 'all')
      throw new ForbiddenException('Changing global variant settings requires all-location scope.');
    const { variantIds, lowStockThreshold, reorderQuantity, tracked, policy } = input;
    this.distinct(variantIds);
    if (lowStockThreshold === undefined && reorderQuantity == null && tracked == null && !policy)
      throw new BadRequestException('Provide a threshold, reorder quantity or tracking setting.');
    return this.transact(async tx => {
      const where = { variantId: { in: variantIds } };
      if (
        tracked === false &&
        (await tx.inventoryBalance.count({
          where: { ...where, OR: [{ onHand: { gt: 0 } }, { incoming: { gt: 0 } }] },
        }))
      )
        throw new ConflictException(
          'Resolve stock and inbound transfers before disabling tracking.',
        );

      const updated = await tx.productVariant.updateMany({
        where: { id: { in: variantIds }, active: true },
        data: {
          lowStockThreshold,
          reorderQuantity: reorderQuantity ?? undefined,
          tracked: tracked ?? undefined,
          stockPolicy: policy ?? undefined,
        },
      });
      if (updated.count !== variantIds.length)
        throw new NotFoundException('Some inventory variants are missing or inactive.');
      for (const id of variantIds)
        await this.auditEvent(tx, { key: id, actor }, 'variant_configured', id);
      return { updated: updated.count };
    });
  }

  async listBalances(
    actor: Actor,
    query: { locationId?: string; variantId?: string; page: number; limit: number; low?: boolean },
  ) {
    if (query.locationId) await this.location(this.prisma, query.locationId, actor, false);
    const where: Prisma.InventoryBalanceWhereInput = {
      location: this.scope(actor),
      locationId: query.locationId,
      variantId: query.variantId,
    };
    if (query.low) {
      const allowed = (this.scope(actor).code as { in?: string[] } | undefined)?.in;
      const codes = Array.isArray(allowed) ? allowed : null;
      if (codes?.length === 0) return [];
      const rows = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT b.id FROM inventory_balances b
        JOIN inventory_locations l ON l.id = b.location_id
        JOIN product_variants v ON v.id = b.variant_id
        LEFT JOIN inventory_store_policies p ON p.id = 'default'
        WHERE b.verified AND l.active AND v.active AND v.tracked
        AND (${codes === null} OR l.code = ANY(${codes ?? []}::text[]))
        AND (${query.locationId ?? null}::text IS NULL OR l.id = ${query.locationId ?? null})
        AND (${query.variantId ?? null}::text IS NULL OR b.variant_id = ${query.variantId ?? null})
        AND b.on_hand - b.reserved - b.unavailable <= COALESCE(b.low_stock_threshold_override, v.low_stock_threshold, p.default_low_stock_threshold, 4)
        ORDER BY b.variant_id, b.location_id OFFSET ${(query.page - 1) * query.limit} LIMIT ${query.limit}
      `;
      where.id = { in: rows.map(row => row.id) };
    }
    const rows = await this.prisma.inventoryBalance.findMany({
      where,
      orderBy: [{ variantId: 'asc' }, { locationId: 'asc' }],
      include: {
        variant: {
          select: { sku: true, size: true, product: { select: { id: true, name: true } } },
        },
      },
      ...(query.low ? {} : { skip: (query.page - 1) * query.limit, take: query.limit }),
    });
    return rows.map(row => ({ ...row, available: row.verified ? available(row) : null }));
  }

  async movements(
    actor: Actor,
    query: { locationId?: string; variantId?: string; page: number; limit: number },
  ) {
    if (query.locationId) await this.location(this.prisma, query.locationId, actor, false);
    return this.prisma.inventoryMovement.findMany({
      where: {
        location: this.scope(actor),
        locationId: query.locationId,
        variantId: query.variantId,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
  }

  adjustments(actor: Actor, page: number, limit: number) {
    return this.prisma.inventoryAdjustment.findMany({
      where: { location: this.scope(actor) },
      include: { items: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  async adjust(
    context: Operation & { actor: Actor },
    input: {
      locationId: string;
      reason: string;
      notes?: string;
      externalRef?: string;
      items: (Line & { operation: InventoryAdjustmentOperation })[];
    },
    permissions: ReadonlySet<GranularPermission>,
    transaction?: Tx,
  ) {
    for (const item of input.items) {
      const permission = item.operation === 'receive' ? 'inventory.receive' : 'inventory.adjust';
      if (
        !permissions.has(permission) ||
        (['correct', 'set', 'opening_balance'].includes(item.operation) &&
          !permissions.has('inventory.approve_adjustment'))
      ) {
        throw new ForbiddenException('Your role does not allow one or more adjustment operations.');
      }
    }
    const key = this.key(context, 'adjust', input.locationId);
    const execute = async (tx: Tx) => {
      await this.location(tx, input.locationId, context.actor, false);
      const existing = await tx.inventoryAdjustment.findUnique({
        where: { idempotencyKey: key },
        include: { items: true },
      });
      if (existing) {
        const same =
          existing.reason === input.reason &&
          existing.notes === (input.notes ?? '') &&
          existing.externalRef === (input.externalRef ?? '') &&
          existing.items.length === input.items.length &&
          existing.items.every(row =>
            input.items.some(
              item =>
                row.variantId === item.variantId &&
                row.operation === item.operation &&
                row.quantity === item.quantity,
            ),
          );
        if (!same)
          throw new ConflictException(
            'Operation key has already been used with different adjustment details.',
          );
        return existing;
      }
      await this.location(tx, input.locationId, context.actor);
      this.distinct(input.items.map(line => line.variantId));
      const adjustment = await tx.inventoryAdjustment.create({
        data: {
          locationId: input.locationId,
          idempotencyKey: key,
          reference: reference('ADJ'),
          status: 'posted',
          reason: input.reason,
          notes: input.notes,
          externalRef: input.externalRef,
          createdByStaffId: context.actor.id,
          createdByLabel: context.actor.fullName,
          postedByStaffId: context.actor.id,
          postedByLabel: context.actor.fullName,
          postedAt: new Date(),
        },
      });
      for (const item of [...input.items].sort((a, b) => a.variantId.localeCompare(b.variantId))) {
        const line = { variantId: item.variantId, locationId: input.locationId };
        const prior = await this.balance(tx, line.variantId, line.locationId);
        if (item.operation === 'opening_balance' && prior?.verified)
          throw new ConflictException('Opening stock is already recorded.');
        if (
          !prior?.verified &&
          !['receive', 'opening_balance', 'set', 'correct'].includes(item.operation)
        )
          throw new ConflictException('Verify opening stock first.');
        const result = computeAdjustmentOutcome(
          prior ? this.quantities(prior) : zero,
          item.operation,
          item.quantity,
        );
        if (!result.ok) throw new ConflictException(result.message);
        const movement = await this.record(
          tx,
          context,
          line,
          prior,
          result.next,
          `adjustment.${item.operation}`,
          adjustment.id,
          {
            verify: true,
            reason: input.reason,
            notes: input.notes,
            externalRef: input.externalRef,
          },
        );
        await tx.inventoryAdjustmentItem.create({
          data: { ...item, adjustmentId: adjustment.id, movementId: movement.id },
        });
      }
      await this.auditEvent(tx, context, 'adjustment_posted', adjustment.id);
      return tx.inventoryAdjustment.findUniqueOrThrow({
        where: { id: adjustment.id },
        include: { items: true },
      });
    };
    return transaction ? execute(transaction) : this.transact(execute);
  }

  private distinct(keys: string[]) {
    if (!keys.length || keys.length > 100 || new Set(keys).size !== keys.length)
      throw new BadRequestException('Provide 1–100 distinct stock lines.');
  }

  private quantities(value: Quantities): Quantities {
    return {
      onHand: value.onHand,
      reserved: value.reserved,
      unavailable: value.unavailable,
      incoming: value.incoming,
    };
  }

  listTransfers(actor: Actor, page: number, limit: number) {
    return this.prisma.inventoryTransfer.findMany({
      where: { sourceLocation: this.scope(actor), destinationLocation: this.scope(actor) },
      include: { items: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  async createTransfer(
    context: Operation & { actor: Actor },
    input: {
      sourceLocationId: string;
      destinationLocationId: string;
      items: Line[];
      notes?: string;
    },
  ) {
    if (input.sourceLocationId === input.destinationLocationId)
      throw new BadRequestException('Choose two different locations.');
    const key = this.key(context, 'transfer', '');
    return this.transact(async tx => {
      await this.location(tx, input.sourceLocationId, context.actor);
      await this.location(tx, input.destinationLocationId, context.actor);
      this.distinct(input.items.map(line => line.variantId));
      const existing = await tx.inventoryTransfer.findUnique({
        where: { idempotencyKey: key },
        include: { items: true },
      });
      if (existing) {
        if (
          existing.sourceLocationId !== input.sourceLocationId ||
          existing.destinationLocationId !== input.destinationLocationId ||
          existing.notes !== (input.notes ?? '') ||
          existing.items.length !== input.items.length ||
          existing.items.some(
            row =>
              !input.items.some(
                item => item.variantId === row.variantId && item.quantity === row.requestedQty,
              ),
          )
        ) {
          throw new ConflictException(
            'Operation key has already been used with different transfer details.',
          );
        }
        return existing;
      }
      for (const line of input.items)
        await this.balance(tx, line.variantId, input.sourceLocationId);
      const row = await tx.inventoryTransfer.create({
        data: {
          sourceLocationId: input.sourceLocationId,
          destinationLocationId: input.destinationLocationId,
          idempotencyKey: key,
          reference: reference('TRF'),
          notes: input.notes,
          createdByStaffId: context.actor.id,
          createdByLabel: context.actor.fullName,
          items: {
            create: input.items.map(line => ({
              variantId: line.variantId,
              requestedQty: line.quantity,
            })),
          },
        },
        include: { items: true },
      });
      await this.auditEvent(tx, context, 'transfer_created', row.id);
      return row;
    });
  }

  async transfer(
    context: Operation & { actor: Actor },
    id: string,
    action: 'dispatch' | 'receive' | 'cancel',
    quantities?: Line[],
  ) {
    const key = this.key(context, action, id);
    return this.transact(async tx => {
      const row = await tx.inventoryTransfer.findUnique({
        where: { id },
        include: { items: { orderBy: { variantId: 'asc' } } },
      });
      if (!row) throw new NotFoundException('Transfer not found.');
      const source = row.sourceLocationId;
      const dest = row.destinationLocationId;
      await this.location(tx, source, context.actor, false);
      await this.location(tx, dest, context.actor, false);
      const previous = await tx.inventoryMovement.findUnique({ where: { idempotencyKey: key } });
      if (previous) {
        if (previous.externalRef !== this.payloadFingerprint(quantities))
          throw new ConflictException('Receipt details differ from the earlier operation.');
        return row;
      }
      if (action === 'cancel' && row.status === 'cancelled') return row;
      const transition = validateTransferTransition(row.status, action);
      if (!transition.allowed) throw new ConflictException(transition.reason);
      if (action === 'cancel') {
        await this.auditEvent(tx, context, 'transfer_cancelled', id);
        return tx.inventoryTransfer.update({
          where: { id },
          data: { status: 'cancelled', cancelledAt: new Date() },
          include: { items: true },
        });
      }
      await this.location(tx, source, context.actor);
      await this.location(tx, dest, context.actor);
      if (quantities) this.distinct(quantities.map(item => item.variantId));
      if (quantities?.some(item => !row.items.some(line => line.variantId === item.variantId)))
        throw new BadRequestException('Receipt contains a variant outside this transfer.');
      let marker = true;
      let complete = true;
      for (const item of row.items) {
        const variantId = item.variantId;
        const outstanding = item.dispatchedQty - item.receivedQty;
        const quantity =
          action === 'dispatch'
            ? item.requestedQty
            : quantities
              ? (quantities.find(q => q.variantId === variantId)?.quantity ?? 0)
              : outstanding;
        if (action === 'receive' && quantity < outstanding) complete = false;
        if (!quantity) continue;
        if (action === 'receive' && quantity > outstanding)
          throw new ConflictException('Receipt exceeds the outstanding transfer quantity.');
        const before = await this.balance(tx, variantId, dest, action === 'dispatch');
        const dst = this.quantities(before ?? zero);
        const markerOptions = marker
          ? { key, externalRef: this.payloadFingerprint(quantities) }
          : {};
        marker = false;
        if (action === 'dispatch') {
          const from = await this.balance(tx, variantId, source);
          if (!from?.verified || available(from) < quantity)
            throw new ConflictException('Source location has insufficient verified stock.');
          await this.record(
            tx,
            context,
            { variantId, locationId: source },
            from,
            { ...this.quantities(from), onHand: from.onHand - quantity },
            'transfer.dispatch',
            id,
          );
          await this.record(
            tx,
            context,
            { variantId, locationId: dest },
            before,
            { ...dst, incoming: dst.incoming + quantity },
            'transfer.incoming',
            id,
            markerOptions,
          );
        } else {
          if (dst.incoming < quantity)
            throw new ConflictException('Outstanding incoming stock does not match this receipt.');
          await this.record(
            tx,
            context,
            { variantId, locationId: dest },
            before,
            { ...dst, incoming: dst.incoming - quantity, onHand: dst.onHand + quantity },
            'transfer.receive',
            id,
            markerOptions,
          );
        }
        await tx.inventoryTransferItem.update({
          where: { id: item.id },
          data:
            action === 'dispatch'
              ? { dispatchedQty: quantity }
              : { receivedQty: { increment: quantity } },
        });
      }
      if (marker) throw new BadRequestException('No stock was selected for this operation.');
      await this.auditEvent(tx, context, `transfer_${action}`, id);
      return tx.inventoryTransfer.update({
        where: { id },
        include: { items: true },
        data:
          action === 'dispatch'
            ? {
                status: 'in_transit',
                dispatchedByStaffId: context.actor.id,
                dispatchedByLabel: context.actor.fullName,
                dispatchedAt: new Date(),
              }
            : {
                status: complete ? 'received' : 'partially_received',
                receivedByStaffId: context.actor.id,
                receivedByLabel: context.actor.fullName,
                receivedAt: complete ? new Date() : null,
              },
      });
    });
  }

  private payloadFingerprint(payload: Line[] | undefined) {
    return createHash('sha256')
      .update(
        JSON.stringify(
          payload ? [...payload].sort((a, b) => a.variantId.localeCompare(b.variantId)) : null,
        ),
      )
      .digest('hex');
  }

  listCounts(actor: Actor, page: number, limit: number) {
    return this.prisma.stockCount.findMany({
      where: { location: this.scope(actor) },
      include: { items: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  async startCount(
    context: Operation & { actor: Actor },
    input: { locationId: string; variantIds: string[]; notes?: string },
  ) {
    this.distinct(input.variantIds);
    const key = this.key(context, 'count', input.locationId);
    return this.transact(async tx => {
      await this.location(tx, input.locationId, context.actor);
      const existing = await tx.stockCount.findUnique({
        where: { idempotencyKey: key },
        include: { items: true },
      });
      if (existing) {
        if (
          existing.notes !== (input.notes ?? '') ||
          existing.items.length !== input.variantIds.length ||
          existing.items.some(item => !input.variantIds.includes(item.variantId))
        )
          throw new ConflictException(
            'Operation key has already been used with different count details.',
          );
        return existing;
      }
      const items = [];
      for (const variantId of [...input.variantIds].sort()) {
        const balance = await this.balance(tx, variantId, input.locationId);
        items.push({
          variantId,
          expectedOnHand: balance?.onHand ?? 0,
          snapshotVersion: balance?.version ?? 0,
        });
      }
      const count = await tx.stockCount.create({
        data: {
          locationId: input.locationId,
          reference: reference('CNT'),
          idempotencyKey: key,
          notes: input.notes,
          createdByStaffId: context.actor.id,
          createdByLabel: context.actor.fullName,
          items: { create: items },
        },
        include: { items: true },
      });
      await this.auditEvent(tx, context, 'count_created', count.id);
      return count;
    });
  }

  async updateCount(actor: Actor, id: string, input: CountProgressDto) {
    return this.transact(async tx => {
      const count = await tx.stockCount.findUnique({ where: { id }, include: { items: true } });
      if (!count) throw new NotFoundException('Stock count not found.');
      await this.location(tx, count.locationId, actor, false);
      if (count.status === 'completed' || count.status === 'cancelled')
        throw new ConflictException('This count cannot be edited.');
      if (input.lines?.length) {
        this.distinct(input.lines.map(line => line.variantId));
        for (const line of input.lines) {
          const item = count.items.find(row => row.variantId === line.variantId);
          if (!item)
            throw new BadRequestException('A count line is outside the recorded snapshot.');
          await tx.stockCountItem.update({
            where: { id: item.id },
            data: { countedOnHand: line.countedOnHand, notes: line.notes },
          });
        }
      }
      await this.auditEvent(tx, { key: id, actor }, 'count_updated', id);
      return tx.stockCount.update({
        where: { id },
        data: {
          status: input.status,
          ...(input.status === 'cancelled' && { cancelledAt: new Date() }),
        },
        include: { items: true },
      });
    });
  }

  async completeCount(context: Operation & { actor: Actor }, id: string, lines: Line[]) {
    this.distinct(lines.map(line => line.variantId));
    return this.transact(async tx => {
      const count = await tx.stockCount.findUnique({
        where: { id },
        include: { items: { orderBy: { variantId: 'asc' } } },
      });
      if (!count) throw new NotFoundException('Stock count not found.');
      await this.location(tx, count.locationId, context.actor, false);
      if (count.status === 'completed') {
        if (
          count.items.length === lines.length &&
          count.items.every(item =>
            lines.some(
              line => line.variantId === item.variantId && line.quantity === item.countedOnHand,
            ),
          )
        )
          return count;
        throw new ConflictException('The completed count cannot be edited.');
      }
      if (
        count.status !== 'draft' &&
        count.status !== 'in_progress' &&
        count.status !== 'ready_for_review'
      )
        throw new ConflictException('This count cannot be completed.');
      await this.location(tx, count.locationId, context.actor);
      if (count.items.length !== lines.length)
        throw new BadRequestException('Enter a quantity for every counted variant.');
      for (const item of count.items) {
        const quantity = lines.find(line => line.variantId === item.variantId)?.quantity;
        if (quantity === undefined)
          throw new BadRequestException('Enter a quantity for every counted variant.');
        const line = { variantId: item.variantId, locationId: count.locationId };
        const prior = await this.balance(tx, line.variantId, line.locationId);
        if ((prior?.version ?? 0) !== item.snapshotVersion)
          throw new ConflictException(
            'Stock changed after this count started. Start a new count before posting.',
          );
        const result = computeAdjustmentOutcome(
          this.quantities(prior ?? zero),
          'correct',
          quantity,
        );
        if (!result.ok) throw new ConflictException(result.message);
        await this.record(tx, context, line, prior, result.next, 'count.complete', id, {
          verify: true,
        });
        await tx.stockCountItem.update({
          where: { id: item.id },
          data: { countedOnHand: quantity, appliedDelta: result.deltaOnHand },
        });
      }
      await this.auditEvent(tx, context, 'count_completed', id);
      return tx.stockCount.update({
        where: { id },
        include: { items: true },
        data: {
          status: 'completed',
          completedAt: new Date(),
          completedByStaffId: context.actor.id,
          completedByLabel: context.actor.fullName,
        },
      });
    });
  }

  async reserve(
    context: Operation,
    input: { items: ReservationLine[]; expiresAt: Date; externalRef?: string },
    transaction?: Tx,
  ) {
    const sort = (a: ReservationLine, b: ReservationLine) =>
      a.variantId.localeCompare(b.variantId) || a.locationId.localeCompare(b.locationId);
    this.distinct(input.items.map(line => JSON.stringify([line.variantId, line.locationId])));
    const key = this.key(context, 'reserve', '');
    const execute = async (tx: Tx) => {
      for (const line of input.items) await this.location(tx, line.locationId, context.actor);
      const existing = await tx.inventoryReservation.findUnique({
        where: { idempotencyKey: key },
        include: { items: true },
      });
      if (existing) {
        if (
          existing.expiresAt?.getTime() !== input.expiresAt.getTime() ||
          existing.externalRef !== (input.externalRef ?? '') ||
          existing.items.length !== input.items.length ||
          existing.items.some(
            row =>
              !input.items.some(
                item =>
                  item.locationId === row.locationId &&
                  item.variantId === row.variantId &&
                  item.quantity === row.quantity,
              ),
          )
        ) {
          throw new ConflictException(
            'Operation key has already been used with different reservation details.',
          );
        }
        return existing;
      }
      if (
        !Number.isFinite(input.expiresAt.getTime()) ||
        input.expiresAt <= new Date() ||
        input.expiresAt.getTime() > Date.now() + 86_400_000
      ) {
        throw new BadRequestException('Reservation expiry must be within the next 24 hours.');
      }
      const row = await tx.inventoryReservation.create({
        data: {
          reference: reference('RSV'),
          idempotencyKey: key,
          expiresAt: input.expiresAt,
          externalRef: input.externalRef,
          actorStaffId: context.actor?.id,
          actorLabel: context.actor?.fullName ?? 'System',
          items: { create: input.items },
        },
        include: { items: true },
      });
      for (const { quantity, ...line } of [...input.items].sort(sort)) {
        const before = await this.balance(tx, line.variantId, line.locationId);
        if (
          !Number.isSafeInteger(quantity) ||
          quantity < 1 ||
          !before?.verified ||
          available(before) < quantity
        )
          throw new ConflictException('Insufficient verified stock for reservation.');
        await this.record(
          tx,
          context,
          line,
          before,
          { ...this.quantities(before), reserved: before.reserved + quantity },
          'reservation.reserve',
          row.id,
        );
      }
      await this.auditEvent(tx, context, 'reserved', row.id);
      return row;
    };
    return transaction ? execute(transaction) : this.transact(execute);
  }

  async resolveReservation(
    context: Operation,
    id: string,
    to: 'released' | 'expired' | 'consumed',
    transaction?: Tx,
  ) {
    const execute = async (tx: Tx) => {
      const row = await tx.inventoryReservation.findUnique({
        where: { id },
        include: { items: { orderBy: [{ variantId: 'asc' }, { locationId: 'asc' }] } },
      });
      if (!row) throw new NotFoundException('Reservation not found.');
      for (const item of row.items) await this.location(tx, item.locationId, context.actor, false);
      const transition = validateReservationTransition(row.status, to);
      if (!transition.allowed) throw new ConflictException(transition.reason);
      if (transition.idempotentNoop) return row;
      if (to === 'expired' && (!row.expiresAt || row.expiresAt > new Date()))
        throw new ConflictException('Reservation has not expired.');
      if (to === 'consumed' && row.expiresAt && row.expiresAt <= new Date())
        throw new ConflictException('Reservation has expired.');
      for (const { variantId, locationId, quantity } of row.items) {
        const before = await this.balance(tx, variantId, locationId, false);
        if (!before || before.reserved < quantity)
          throw new ConflictException('Reservation stock does not match the ledger.');
        await this.record(
          tx,
          context,
          { variantId, locationId },
          before,
          {
            ...this.quantities(before),
            reserved: before.reserved - quantity,
            onHand: before.onHand - (to === 'consumed' ? quantity : 0),
          },
          `reservation.${to}`,
          id,
        );
      }
      const date = new Date();
      await this.auditEvent(tx, context, `reservation_${to}`, id);
      return tx.inventoryReservation.update({
        where: { id },
        include: { items: true },
        data: {
          status: to,
          ...(to === 'released'
            ? { releasedAt: date }
            : to === 'expired'
              ? { expiredAt: date }
              : { consumedAt: date }),
        },
      });
    };
    return transaction ? execute(transaction) : this.transact(execute);
  }

  async preserveOrderReservations(transaction: Tx, reservationIds: string[]) {
    const updated = await transaction.inventoryReservation.updateMany({
      where: { id: { in: reservationIds }, status: 'active', expiresAt: { gt: new Date() } },
      data: { expiresAt: null },
    });
    if (updated.count !== reservationIds.length)
      throw new ConflictException('The order no longer has all its stock holds.');
  }

  async expireReservations() {
    const rows = await this.prisma.inventoryReservation.findMany({
      where: { status: 'active', expiresAt: { lte: new Date() }, commerceOrderItem: { is: null } },
      orderBy: { expiresAt: 'asc' },
      take: 100,
      select: { id: true },
    });
    for (const { id } of rows) {
      try {
        await this.resolveReservation({ key: 'expiration' }, id, 'expired');
      } catch (error) {
        if (!(error instanceof ConflictException)) throw error;
      }
    }
  }
}
