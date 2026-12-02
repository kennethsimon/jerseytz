import 'reflect-metadata';
import type { GranularPermission } from '@jerseytz/domain';
import { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import { InventoryService } from '../../src/modules/inventory/inventory.service.js';
import { SecurityAuditService } from '../../src/modules/security-audit/security-audit.service.js';
import {
  startIsolatedTestPostgres,
  type IsolatedPostgresHandle,
} from '../helpers/ephemeral-postgres.js';

describe('Transactional inventory on PostgreSQL', () => {
  let pg: IsolatedPostgresHandle;
  let prisma: PrismaService;
  let inventory: InventoryService;
  const actor = {
    id: '88d8501b-2016-4c49-8062-65b64df1dabd',
    fullName: 'Inventory test',
    locationScopeMode: 'all' as const,
    assignedLocationCodes: [],
  };
  const permissions = new Set<GranularPermission>([
    'inventory.receive',
    'inventory.adjust',
    'inventory.approve_adjustment',
  ]);
  const ctx = (key: string) => ({ actor, key });
  const hold = (key: string, quantity: number) =>
    inventory.reserve(
      { key },
      {
        expiresAt: new Date(Date.now() + 60_000),
        items: [{ variantId: 'test-small', locationId: 'source', quantity }],
      },
    );
  const adjust = (key: string, operation: 'receive' | 'remove', quantity: number) =>
    inventory.adjust(
      ctx(key),
      {
        locationId: 'source',
        reason: 'test',
        items: [{ variantId: 'test-small', operation, quantity }],
      },
      permissions,
    );

  beforeAll(async () => {
    pg = await startIsolatedTestPostgres();
    prisma = new PrismaService({
      url: pg.databaseUrl,
      redactedUrl: '[test]',
      poolMax: 10,
      connectTimeoutSeconds: 5,
    });
    await prisma.onModuleInit();
    inventory = new InventoryService(prisma, new SecurityAuditService(prisma));
    await prisma.staffMemberRecord.create({
      data: {
        id: actor.id,
        firstName: 'Inventory',
        lastName: 'Test',
        email: 'inventory@example.test',
        normalizedEmail: 'inventory@example.test',
      },
    });
    await prisma.product.create({
      data: {
        id: 'test-product',
        slug: 'test-product',
        name: 'Test jersey',
        category: 'club',
        seasonLabel: '2026',
        basePriceTzs: 1000,
        variants: { create: { id: 'test-small', sku: 'TEST-S', size: 'S', tracked: true } },
      },
    });
    await prisma.inventoryLocation.createMany({
      data: [
        { id: 'source', code: 'SRC', name: 'Source' },
        { id: 'destination', code: 'DST', name: 'Destination' },
      ],
    });
  }, 45_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await pg?.cleanup();
  });

  it('deduplicates receipts, prevents competing oversells, and releases a hold only once', async () => {
    await Promise.all([adjust('initial', 'receive', 2), adjust('initial', 'receive', 2)]);
    const attempts = await Promise.allSettled([hold('hold-first', 2), hold('hold-second', 2)]);
    const winners = attempts.flatMap(result =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    expect(winners).toHaveLength(1);
    await expect(adjust('protected-removal', 'remove', 1)).rejects.toThrow();
    await Promise.all([
      inventory.resolveReservation({ key: 'a' }, winners[0]!.id, 'released'),
      inventory.resolveReservation({ key: 'b' }, winners[0]!.id, 'released'),
    ]);
    const row = await prisma.inventoryBalance.findFirstOrThrow({ where: { locationId: 'source' } });
    expect(row).toMatchObject({ onHand: 2, reserved: 0, verified: true });
    expect(
      await prisma.inventoryMovement.count({ where: { movementType: 'reservation.released' } }),
    ).toBe(1);
  });

  it('rolls back both balances and ledger when a later adjustment line fails', async () => {
    await expect(
      inventory.adjust(
        ctx('rollback'),
        {
          locationId: 'source',
          reason: 'test-rollback',
          items: [
            { variantId: 'test-small', operation: 'receive', quantity: 2 },
            { variantId: 'zzz-unknown', operation: 'receive', quantity: 1 },
          ],
        },
        permissions,
      ),
    ).rejects.toThrow();
    expect(await prisma.inventoryMovement.count({ where: { reason: 'test-rollback' } })).toBe(0);
    expect(await prisma.inventoryAdjustment.count({ where: { reason: 'test-rollback' } })).toBe(0);
    expect(
      await prisma.inventoryBalance.findFirst({ where: { locationId: 'source' } }),
    ).toMatchObject({ onHand: 2 });
  });

  it('denies a restricted actor and rejects a stale count', async () => {
    const restricted = {
      ...actor,
      locationScopeMode: 'selected' as const,
      assignedLocationCodes: ['DST'],
    };
    await expect(
      inventory.adjust(
        { key: 'denied', actor: restricted },
        {
          locationId: 'source',
          reason: 'test',
          items: [{ variantId: 'test-small', operation: 'receive', quantity: 1 }],
        },
        permissions,
      ),
    ).rejects.toThrow('outside your assigned scope');
    const count = await inventory.startCount(ctx('count'), {
      locationId: 'source',
      variantIds: ['test-small'],
    });
    await adjust('after-count', 'receive', 1);
    await expect(
      inventory.completeCount(ctx('stale'), count.id, [{ variantId: 'test-small', quantity: 2 }]),
    ).rejects.toThrow('Stock changed');
  });

  it('dispatches and receives a transfer only once', async () => {
    const row = await inventory.createTransfer(ctx('new-transfer'), {
      sourceLocationId: 'source',
      destinationLocationId: 'destination',
      items: [{ variantId: 'test-small', quantity: 1 }],
    });
    await inventory.transfer(ctx('dispatch'), row.id, 'dispatch');
    await Promise.all([
      inventory.transfer(ctx('receipt'), row.id, 'receive'),
      inventory.transfer(ctx('receipt'), row.id, 'receive'),
    ]);
    expect(
      await prisma.inventoryBalance.findFirst({ where: { locationId: 'destination' } }),
    ).toMatchObject({ onHand: 1, incoming: 0 });
    expect(
      await prisma.inventoryMovement.count({ where: { movementType: 'transfer.receive' } }),
    ).toBe(1);
  });
  it('serializes competing removal and reservation without losing or overselling stock', async () => {
    await adjust('race-baseline', 'receive', 5);
    const before = await prisma.inventoryBalance.findFirstOrThrow({
      where: { locationId: 'source' },
    });
    const results = await Promise.allSettled([
      adjust('race-remove', 'remove', before.onHand),
      hold('race-hold', before.onHand),
    ]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const reserved = results[1];
    if (reserved.status === 'fulfilled') {
      const row = await prisma.inventoryBalance.findFirstOrThrow({
        where: { locationId: 'source' },
      });
      expect(row).toMatchObject({ onHand: before.onHand, reserved: before.onHand });
      await inventory.resolveReservation({ key: 'race-consume' }, reserved.value.id, 'consumed');
    }
    expect(
      await prisma.inventoryBalance.findFirstOrThrow({ where: { locationId: 'source' } }),
    ).toMatchObject({ onHand: 0, reserved: 0 });
  });

  it('expires overdue reservations once and rejects consumption after expiry', async () => {
    await adjust('expiry-baseline', 'receive', 2);
    const reservation = await hold('expiry-hold', 2);
    await prisma.inventoryReservation.update({
      where: { id: reservation.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(
      inventory.resolveReservation({ key: 'too-late' }, reservation.id, 'consumed'),
    ).rejects.toThrow('Reservation has expired');
    await Promise.all([inventory.expireReservations(), inventory.expireReservations()]);
    expect(
      await prisma.inventoryReservation.findUnique({ where: { id: reservation.id } }),
    ).toMatchObject({ status: 'expired' });
    expect(
      await prisma.inventoryBalance.findFirstOrThrow({ where: { locationId: 'source' } }),
    ).toMatchObject({ onHand: 2, reserved: 0 });
    expect(
      await prisma.inventoryMovement.count({
        where: { movementType: 'reservation.expired' },
      }),
    ).toBe(1);
  });
});
