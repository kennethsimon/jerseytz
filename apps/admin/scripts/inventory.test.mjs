import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { initialCatalogue } from '../lib/catalogue/model.ts';
import { publishedCatalogue } from '../lib/catalogue/public.ts';
import {
  DEFAULT_LOCATION_ID,
  initialInventory,
  listVariantInventory,
  summarizeInventory,
  variantInventoryRow,
} from '../lib/inventory/model.ts';
import {
  applyAdjustment,
  applyBulkConfig,
  applyTransfer,
  completeStockCount,
  createStockCount,
  deleteLocation,
  InventoryError,
  saveLocation,
  updateInventorySettings,
  updateStockCount,
} from '../lib/inventory/operations.ts';
import { exportInventoryCsv, exportMovementsCsv, parseInventoryCsvImport } from '../lib/inventory/csv.ts';
import { localInventoryRepository } from '../lib/inventory/repository.ts';

test('full stock lifecycle: receive, remove, damage, restore, idempotency, negative guard, and valuation', () => {
  const catalogue = initialCatalogue();
  const argentina = catalogue.products.find(p => p.id === 'argentina');
  argentina.cost = 35000; // verified cost per item
  const variantM = argentina.variants.find(v => v.size === 'M');

  let state = initialInventory(catalogue);
  assert.equal(variantInventoryRow(catalogue, state, argentina, variantM).status, 'unverified');

  // 1. Receive 20 units
  state = applyAdjustment(state, catalogue, {
    idempotencyKey: 'recv-20',
    locationId: DEFAULT_LOCATION_ID,
    type: 'receive',
    reason: 'new-stock',
    externalRef: 'PO-101',
    lines: [{ variantId: variantM.id, quantity: 20 }],
  });
  let row = variantInventoryRow(catalogue, state, argentina, variantM);
  assert.equal(row.onHand, 20);
  assert.equal(row.available, 20);
  assert.equal(row.status, 'in-stock');
  assert.equal(state.movements.length, 1);
  assert.equal(state.movements[0].type, 'received');
  assert.equal(state.movements[0].delta, 20);

  // Repeated idempotency key does not duplicate adjustment
  const same = applyAdjustment(state, catalogue, {
    idempotencyKey: 'recv-20',
    locationId: DEFAULT_LOCATION_ID,
    type: 'receive',
    reason: 'new-stock',
    lines: [{ variantId: variantM.id, quantity: 20 }],
  });
  assert.equal(same.movements.length, 1);

  // 2. Remove 3 units
  state = applyAdjustment(state, catalogue, {
    locationId: DEFAULT_LOCATION_ID,
    type: 'remove',
    reason: 'lost',
    lines: [{ variantId: variantM.id, quantity: 3 }],
  });
  row = variantInventoryRow(catalogue, state, argentina, variantM);
  assert.equal(row.onHand, 17);
  assert.equal(row.available, 17);

  // 3. Mark 2 units damaged
  state = applyAdjustment(state, catalogue, {
    locationId: DEFAULT_LOCATION_ID,
    type: 'damage',
    reason: 'damaged',
    lines: [{ variantId: variantM.id, quantity: 2 }],
  });
  row = variantInventoryRow(catalogue, state, argentina, variantM);
  assert.equal(row.onHand, 17);
  assert.equal(row.unavailable, 2);
  assert.equal(row.available, 15);

  // 4. Restore 1 damaged unit
  state = applyAdjustment(state, catalogue, {
    locationId: DEFAULT_LOCATION_ID,
    type: 'restore',
    reason: 'correction',
    lines: [{ variantId: variantM.id, quantity: 1 }],
  });
  row = variantInventoryRow(catalogue, state, argentina, variantM);
  assert.equal(row.onHand, 17);
  assert.equal(row.unavailable, 1);
  assert.equal(row.available, 16);
  assert.equal(state.movements.length, 4);

  // 5. Invalid negative adjustment rejected
  assert.throws(
    () => applyAdjustment(state, catalogue, {
      locationId: DEFAULT_LOCATION_ID,
      type: 'remove',
      reason: 'lost',
      lines: [{ variantId: variantM.id, quantity: 99 }],
    }),
    InventoryError,
  );

  // 6. Valuation uses verified cost (17 * 35,000 = 595,000), NOT retail selling price
  const summary = summarizeInventory(catalogue, state);
  assert.equal(summary.costValue, 17 * 35000);
  assert.equal(summary.costComplete, true);
});

test('low-stock threshold, out-of-stock precedence, and storefront availability projection', () => {
  const catalogue = initialCatalogue();
  const barca = catalogue.products.find(p => p.id === 'barcelona');
  const variantL = barca.variants.find(v => v.size === 'L');
  let state = initialInventory(catalogue);

  state = applyAdjustment(state, catalogue, {
    locationId: DEFAULT_LOCATION_ID,
    type: 'receive',
    reason: 'new-stock',
    lines: [{ variantId: variantL.id, quantity: 4 }],
  });
  state = applyBulkConfig(state, catalogue, {
    variantIds: [variantL.id],
    lowStockThreshold: 5,
    reorderQuantity: 15,
  });

  let row = variantInventoryRow(catalogue, state, barca, variantL);
  assert.equal(row.status, 'low-stock');

  // Reduce available stock to zero -> out-of-stock takes precedence over low-stock
  state = applyAdjustment(state, catalogue, {
    locationId: DEFAULT_LOCATION_ID,
    type: 'remove',
    reason: 'correction',
    lines: [{ variantId: variantL.id, quantity: 4 }],
  });
  row = variantInventoryRow(catalogue, state, barca, variantL);
  assert.equal(row.available, 0);
  assert.equal(row.status, 'out-of-stock');

  // Storefront projection: show-disabled keeps variant with inventory 0 & removes size from availableSizes
  let pub = publishedCatalogue(catalogue, state);
  let pubBarca = pub.products.find(p => p.id === 'barcelona');
  assert.equal(pubBarca.variants.find(v => v.id === variantL.id)?.inventory, 0);
  assert.equal(pubBarca.availableSizes.includes('L'), false);

  // Storefront projection: hide-variants removes zero-stock variant completely
  state = updateInventorySettings(state, { ...state.settings, outOfStockBehavior: 'hide-variants' });
  pub = publishedCatalogue(catalogue, state);
  pubBarca = pub.products.find(p => p.id === 'barcelona');
  assert.equal(pubBarca.variants.some(v => v.id === variantL.id), false);
});

test('multi-location transfer preserves total inventory and enforces location rules', () => {
  const catalogue = initialCatalogue();
  const spain = catalogue.products.find(p => p.id === 'spain');
  const variantS = spain.variants.find(v => v.size === 'S');
  let state = initialInventory(catalogue);

  state = applyAdjustment(state, catalogue, {
    locationId: DEFAULT_LOCATION_ID,
    type: 'receive',
    reason: 'new-stock',
    lines: [{ variantId: variantS.id, quantity: 12 }],
  });

  // Create second location
  state = saveLocation(state, {
    name: 'Kariakoo Retail', code: 'DSM-KRK', type: 'retail',
    region: 'Dar es Salaam', district: 'Ilala', street: 'Kariakoo',
    contact: '', active: true, isDefault: false, notes: '',
  });
  const second = state.locations.find(l => l.code === 'DSM-KRK');
  assert.ok(second);

  // Duplicate code rejected
  assert.throws(() => saveLocation(state, {
    name: 'Duplicate', code: 'DSM-KRK', type: 'warehouse',
    region: '', district: '', street: '', contact: '', active: true, isDefault: false, notes: '',
  }), InventoryError);

  // Same-location transfer rejected
  assert.throws(() => applyTransfer(state, catalogue, {
    sourceLocationId: DEFAULT_LOCATION_ID,
    destinationLocationId: DEFAULT_LOCATION_ID,
    lines: [{ variantId: variantS.id, quantity: 2 }],
  }), InventoryError);

  // Transfer 5 units to second location
  state = applyTransfer(state, catalogue, {
    sourceLocationId: DEFAULT_LOCATION_ID,
    destinationLocationId: second.id,
    reference: 'TRF-001',
    lines: [{ variantId: variantS.id, quantity: 5 }],
  });

  const row = variantInventoryRow(catalogue, state, spain, variantS);
  assert.equal(row.onHand, 12);
  assert.equal(row.available, 12);
  assert.equal(row.locationBreakdown.find(b => b.location.id === DEFAULT_LOCATION_ID)?.available, 7);
  assert.equal(row.locationBreakdown.find(b => b.location.id === second.id)?.available, 5);
  assert.equal(state.movements.filter(m => m.type === 'transfer-out').length, 1);
  assert.equal(state.movements.filter(m => m.type === 'transfer-in').length, 1);

  // Location with stock cannot be deleted
  assert.throws(() => deleteLocation(state, second.id), InventoryError);
});

test('physical stock count detects conflicts, preserves null uncounted lines, and prevents double completion', () => {
  const catalogue = initialCatalogue();
  const germany = catalogue.products.find(p => p.id === 'germany');
  const varM = germany.variants.find(v => v.size === 'M');
  const varL = germany.variants.find(v => v.size === 'L');
  let state = initialInventory(catalogue);

  state = applyAdjustment(state, catalogue, {
    locationId: DEFAULT_LOCATION_ID,
    type: 'receive',
    reason: 'new-stock',
    lines: [{ variantId: varM.id, quantity: 10 }, { variantId: varL.id, quantity: 8 }],
  });

  // Create count snapshot
  const created = createStockCount(state, catalogue, {
    locationId: DEFAULT_LOCATION_ID,
    scope: 'all-tracked',
  });
  state = created.state;
  const countId = created.count.id;

  // Record counted = 7 for M, leave L as null (uncounted != 0)
  state = updateStockCount(state, countId, {
    lines: [{ variantId: varM.id, countedOnHand: 7, notes: '3 missing on shelf' }],
  });

  // Simulate concurrent change after snapshot (receive 2 more of M -> now 12)
  state = applyAdjustment(state, catalogue, {
    locationId: DEFAULT_LOCATION_ID,
    type: 'receive',
    reason: 'new-stock',
    lines: [{ variantId: varM.id, quantity: 2 }],
  });

  // Completing without acknowledging conflicts fails with 409 + conflict details
  assert.throws(
    () => completeStockCount(state, catalogue, countId),
    error => error instanceof InventoryError && error.status === 409 && error.conflicts?.length === 1,
  );

  // Acknowledge conflict and complete
  state = completeStockCount(state, catalogue, countId, { acknowledgeConflicts: true });
  assert.equal(variantInventoryRow(catalogue, state, germany, varM).onHand, 7);
  assert.equal(variantInventoryRow(catalogue, state, germany, varL).onHand, 8); // uncounted remained 8, NOT 0
  assert.equal(state.movements[0].type, 'stock-count');
  assert.equal(state.movements[0].delta, -5); // 7 - 12

  // Completing the same count twice is rejected
  assert.throws(
    () => completeStockCount(state, catalogue, countId, { acknowledgeConflicts: true }),
    error => error instanceof InventoryError && error.status === 409,
  );
});

test('local repository persists across refresh, enforces revision lock, and CSV export/import validates cleanly', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jerseytz-inv-'));
  try {
    const catalogue = initialCatalogue();
    const repo = localInventoryRepository(dir);
    const initial = await repo.read(catalogue);
    assert.equal(initial.revision, 0);

    const variant = catalogue.products[0].variants[0];
    const saved = await repo.mutate(0, catalogue, cur => applyAdjustment(cur, catalogue, {
      locationId: DEFAULT_LOCATION_ID,
      type: 'receive',
      reason: 'new-stock',
      lines: [{ variantId: variant.id, quantity: 15 }],
    }));
    assert.equal(saved.inventory.revision, 1);

    // Optimistic revision conflict
    await assert.rejects(
      () => repo.mutate(0, catalogue, cur => cur),
      error => error instanceof InventoryError && error.status === 409,
    );

    // Reload verifies disk persistence
    const reloaded = await repo.read(catalogue);
    assert.equal(reloaded.revision, 1);
    assert.equal(reloaded.movements.length, 1);

    // CSV export & import validation
    const rows = listVariantInventory(catalogue, reloaded);
    const invCsv = exportInventoryCsv(rows);
    assert.match(invCsv, /Product name,Variant,SKU/);
    const movCsv = exportMovementsCsv(reloaded.movements);
    assert.match(movCsv, /MOV-1001/);

    const parsed = parseInventoryCsvImport(
      `sku,location_code,on_hand\n${variant.sku},DEV-MAIN,25\nUNKNOWN-SKU,DEV-MAIN,5`,
      catalogue,
      reloaded,
    );
    assert.equal(parsed.validCount, 1);
    assert.equal(parsed.errorCount, 1);
    assert.equal(parsed.rows[0].delta, 10);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
