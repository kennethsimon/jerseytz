import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { CommerceOperations } from '../../src/modules/commerce/operations.service.js';
import type { ResolvedAuthenticatedStaff } from '../../src/modules/sessions/staff-session.service.js';
import { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import { CommerceService } from '../../src/modules/commerce/commerce.service.js';
import { InventoryService } from '../../src/modules/inventory/inventory.service.js';
import { PersonalizationService } from '../../src/modules/personalization/personalization.service.js';
import { SecurityAuditService } from '../../src/modules/security-audit/security-audit.service.js';
import {
  startIsolatedTestPostgres,
  type IsolatedPostgresHandle,
} from '../helpers/ephemeral-postgres.js';

describe('Commerce with real PostgreSQL', () => {
  let db: IsolatedPostgresHandle;
  let prisma: PrismaService;
  let commerce: CommerceService;
  let operations: CommerceOperations;
  let staff: ResolvedAuthenticatedStaff['staff'];

  const contact = { name: 'Test Customer', email: 'shopper@example.test', phone: '0712345678' };

  beforeAll(async () => {
    db = await startIsolatedTestPostgres();
    prisma = new PrismaService({
      url: db.databaseUrl,
      redactedUrl: '[test]',
      poolMax: 10,
      connectTimeoutSeconds: 5,
    });
    const inventory = new InventoryService(prisma, new SecurityAuditService(prisma));
    commerce = new CommerceService(prisma, inventory, new PersonalizationService(prisma));
    operations = new CommerceOperations(prisma, inventory, commerce);
    const staffRow = await prisma.staffMemberRecord.create({
      data: {
        firstName: 'Operations',
        lastName: 'Tester',
        email: 'ops@example.test',
        normalizedEmail: 'ops@example.test',
      },
    });
    staff = {
      id: staffRow.id,
      fullName: 'Operations Tester',
      locationScopeMode: 'all',
      assignedLocationCodes: [],
      permissionsSet: new Set(['inventory.receive']),
    } as unknown as ResolvedAuthenticatedStaff['staff'];
    await prisma.inventoryLocation.create({
      data: { id: 'pickup-test', code: 'PICKUP-TEST', name: 'Test pickup', pickupEligible: true },
    });
  }, 45000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.cleanup();
  });

  async function jersey() {
    const id = randomUUID();
    await prisma.product.create({
      data: {
        id,
        slug: id,
        name: 'Test jersey',
        category: 'club',
        seasonLabel: '2026',
        status: 'active',
        basePriceTzs: 40000,
        variants: {
          create: {
            id,
            sku: id,
            size: 'M',
            tracked: true,
            balances: { create: { verified: true, onHand: 1, locationId: 'pickup-test' } },
          },
        },
      },
    });
    return id;
  }

  async function checkout(variantId: string) {
    const owner = { guestDigest: randomUUID().replaceAll('-', '').repeat(2) };
    await commerce.addItem(owner, { variantId, quantity: 1 });
    const session = await commerce.createCheckout(owner);
    const quote = await commerce.quote(owner, session.id, {
      pickupId: 'pickup-test',
      version: session.version,
    });
    const key = randomUUID();
    return {
      owner,
      quote,
      key,
      confirm: () => commerce.confirm(owner, session.id, key, { version: quote.version, contact }),
    };
  }

  it('makes duplicate submissions return the original order and reserves stock only once', async () => {
    const variantId = await jersey();
    const buyer = await checkout(variantId);
    const [first, second] = await Promise.all([buyer.confirm(), buyer.confirm()]);
    expect(first).toEqual(second);
    expect(first).toMatchObject({
      status: 'pending_payment',
      paymentState: 'unpaid',
      totalTzs: 40000,
    });
    expect(
      await prisma.commerceOutboxEvent.count({
        where: { aggregateId: first.id, kind: 'OrderCreated' },
      }),
    ).toBe(1);
    expect(await prisma.inventoryBalance.findFirst({ where: { variantId } })).toMatchObject({
      onHand: 1,
      reserved: 1,
    });
    await expect(commerce.ownedOrder({ guestDigest: '0'.repeat(64) }, first.id)).rejects.toThrow(
      'Order not found',
    );
    await expect(
      commerce.confirm(buyer.owner, buyer.quote.id, buyer.key, {
        version: buyer.quote.version,
        contact: { ...contact, name: 'Different' },
      }),
    ).rejects.toThrow('already been converted');
  });

  it('allows only one of two independent checkouts to compete for the last unit', async () => {
    const variantId = await jersey();
    const buyers = await Promise.all([checkout(variantId), checkout(variantId)]);
    const outcomes = await Promise.allSettled(buyers.map(buyer => buyer.confirm()));
    expect(outcomes.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.commerceOrderItem.count({ where: { variantId } })).toBe(1);
    expect(await prisma.inventoryBalance.findFirst({ where: { variantId } })).toMatchObject({
      onHand: 1,
      reserved: 1,
    });
  });

  it('rejects a changed quote without leaving holds or orders behind', async () => {
    const variantId = await jersey();
    const buyer = await checkout(variantId);
    await prisma.product.update({ where: { id: variantId }, data: { basePriceTzs: 41000 } });
    await expect(buyer.confirm()).rejects.toThrow('Price or delivery has changed');
    expect(await prisma.commerceOrderItem.count({ where: { variantId } })).toBe(0);
    expect(await prisma.inventoryBalance.findFirst({ where: { variantId } })).toMatchObject({
      reserved: 0,
    });
  });
  it('expires and releases an unpaid order, then records a late payment for review', async () => {
    const variantId = await jersey();
    const buyer = await checkout(variantId);
    const order = await buyer.confirm();
    const line = await prisma.commerceOrderItem.findFirstOrThrow({ where: { orderId: order.id } });
    const expiresAt = new Date(Date.now() - 1000);
    await prisma.commerceOrder.update({ where: { id: order.id }, data: { expiresAt } });
    await prisma.inventoryReservation.update({
      where: { id: line.reservationId },
      data: { expiresAt },
    });
    await Promise.all([commerce.expireOrders(), commerce.expireOrders()]);
    expect(await commerce.ownedOrder(buyer.owner, order.id)).toMatchObject({ status: 'expired' });
    expect(await prisma.inventoryBalance.findFirst({ where: { variantId } })).toMatchObject({
      onHand: 1,
      reserved: 0,
    });
    const payment = {
      orderId: order.id,
      providerReference: 'test-' + order.id,
      amountTzs: order.totalTzs,
      currency: 'TZS' as const,
    };
    expect(await operations.recordVerifiedPayment(payment)).toMatchObject({
      outcome: 'reconciliation_required',
    });
    expect(await operations.recordVerifiedPayment(payment)).toMatchObject({
      outcome: 'reconciliation_required',
    });
    expect(
      await prisma.commerceOutboxEvent.count({
        where: { aggregateId: order.id, kind: 'PaymentReconciliationRequired' },
      }),
    ).toBe(1);
  });

  it('allocates each item once, consumes stock at dispatch and restocks only an inspected return', async () => {
    const variantId = await jersey();
    const customer = await prisma.customer.create({
      data: {
        firstName: 'Return',
        lastName: 'Tester',
        normalizedEmail: 'return@example.test',
      },
    });
    const owner = { customerId: customer.id };
    await commerce.addItem(owner, { variantId, quantity: 1 });
    const session = await commerce.createCheckout(owner);
    const quote = await commerce.quote(owner, session.id, {
      pickupId: 'pickup-test',
      version: session.version,
    });
    const order = await commerce.confirm(owner, session.id, randomUUID(), {
      contact,
      version: quote.version,
    });
    const line = await prisma.commerceOrderItem.findFirstOrThrow({ where: { orderId: order.id } });
    await expect(operations.createShipment(staff, order.id, [line.id])).rejects.toThrow(
      'confirmed paid order',
    );
    await operations.recordVerifiedPayment({
      orderId: order.id,
      providerReference: 'test-' + order.id,
      amountTzs: order.totalTzs,
      currency: 'TZS',
    });
    const results = await Promise.allSettled([
      operations.createShipment(staff, order.id, [line.id]),
      operations.createShipment(staff, order.id, [line.id]),
    ]);
    const assigned = results.flatMap(result =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    expect(assigned).toHaveLength(1);
    const shipment = assigned[0]!;
    await expect(operations.shipmentAction(staff, shipment.id, 'pack')).rejects.toThrow(
      'Verify picked lines',
    );
    await operations.pickShipment(staff, shipment.id, [line.id]);
    await operations.shipmentAction(staff, shipment.id, 'pack');
    await Promise.all([
      operations.shipmentAction(staff, shipment.id, 'dispatch'),
      operations.shipmentAction(staff, shipment.id, 'dispatch'),
    ]);
    expect(await prisma.inventoryBalance.findFirst({ where: { variantId } })).toMatchObject({
      onHand: 0,
      reserved: 0,
    });
    await operations.shipmentAction(staff, shipment.id, 'deliver');
    const requested = await operations.requestReturn(customer.id, line.id, 'Synthetic return');
    await expect(operations.returnAction(staff, requested.id, 'restock')).rejects.toThrow(
      'state has changed',
    );
    await operations.returnAction(staff, requested.id, 'approve');
    await operations.returnAction(staff, requested.id, 'receive');
    await operations.returnAction(
      staff,
      requested.id,
      'inspect',
      'Physically inspected in test and sellable.',
      'sellable',
    );
    await Promise.all([
      operations.returnAction(staff, requested.id, 'restock'),
      operations.returnAction(staff, requested.id, 'restock'),
    ]);
    expect(await prisma.inventoryBalance.findFirst({ where: { variantId } })).toMatchObject({
      onHand: 1,
      reserved: 0,
    });
    expect(
      await prisma.inventoryMovement.count({ where: { variantId, reason: 'return_restock' } }),
    ).toBe(1);
  });
  it('merges guest carts only once after sign-in and preserves owner isolation', async () => {
    const variantId = await jersey();
    const customer = await prisma.customer.create({
      data: { firstName: 'Merge', lastName: 'Tester', normalizedEmail: 'merge@example.test' },
    });
    const guestDigest = '7'.repeat(64);
    await commerce.addItem({ guestDigest }, { variantId, quantity: 1 });
    const principal = { guestDigest, customerId: customer.id };
    const [first, second] = await Promise.all([
      commerce.readCart(principal),
      commerce.readCart(principal),
    ]);
    expect(first.items).toHaveLength(1);
    expect(second.items[0]?.quantity).toBe(1);
    expect((await commerce.readCart({ guestDigest })).items).toHaveLength(0);
  });

  it('converts an authorized draft and gates personalized fulfillment on inspection', async () => {
    const variantId = await jersey();
    await prisma.productPersonalizationConfig.create({
      data: { productId: variantId, enabled: true },
    });
    const draft = await commerce.saveDraft(staff.id, {
      source: 'phone',
      contact,
      selection: { version: 0, pickupId: 'pickup-test' },
      items: [{ variantId, quantity: 1, printing: { mode: 'custom', name: 'Test', number: '10' } }],
    });
    expect(await prisma.inventoryBalance.findFirst({ where: { variantId } })).toMatchObject({
      reserved: 0,
    });
    const key = randomUUID();
    const order = await commerce.convertDraft(staff, draft.id, key);
    expect(await commerce.convertDraft(staff, draft.id, key)).toEqual(order);
    expect(order.totalTzs).toBe(45000);
    await operations.recordVerifiedPayment({
      orderId: order.id,
      providerReference: 'test-' + order.id,
      amountTzs: order.totalTzs,
      currency: 'TZS',
    });
    const item = await prisma.commerceOrderItem.findFirstOrThrow({ where: { orderId: order.id } });
    const job = await prisma.jerseyPrintingJob.findUniqueOrThrow({
      where: { orderItemId: item.id },
    });
    await expect(operations.createShipment(staff, order.id, [item.id])).rejects.toThrow(
      'print inspection',
    );
    await operations.printingAction(staff, job.id, 'start');
    await operations.printingAction(staff, job.id, 'review');
    await operations.printingAction(staff, job.id, 'rework', 'Peeling printed number');
    await expect(operations.createShipment(staff, order.id, [item.id])).rejects.toThrow(
      'print inspection',
    );
    await operations.printingAction(staff, job.id, 'start');
    await operations.printingAction(staff, job.id, 'review');
    await operations.printingAction(
      staff,
      job.id,
      'pass',
      'Compared jersey to the purchase snapshot',
    );
    expect(await operations.createShipment(staff, order.id, [item.id])).toMatchObject({
      status: 'picking',
    });
  });
});
