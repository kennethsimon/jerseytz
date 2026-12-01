import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { initialCatalogue } from '../lib/catalogue/model.ts';
import { DEFAULT_LOCATION_ID, initialInventory, variantInventoryRow } from '../lib/inventory/model.ts';
import { applyAdjustment } from '../lib/inventory/operations.ts';
import { initialOrdersState } from '../lib/orders/model.ts';
import {
  cancelOrder,
  createOrder,
  createReturnRequest,
  dispatchFulfillment,
  duplicateDraft,
  markOrderDelivered,
  OrderError,
  recordManualPayment,
  saveDraft,
  startProcessingOrder,
  updateOrderFulfillmentProgress,
  updatePersonalizationJob,
  updateReturnRequest,
} from '../lib/orders/operations.ts';
import { localOrdersRepository } from '../lib/orders/repository.ts';

const sampleCustomer = { firstName: 'Amani', lastName: 'Mushi', phone: '0712 345 678', email: 'amani@example.tz', isGuest: true };
const sampleAddress = {
  method: 'Dar es Salaam courier', region: 'Dar es Salaam', district: 'Kinondoni', ward: 'Msasani',
  street: 'Haile Selassie Rd', building: 'Plot 12', landmark: 'Near Slipway', instructions: 'Call on arrival', deliveryFee: 5000,
};

test('complete order lifecycle: draft -> convert -> pay -> reserve -> personalization + rework -> partial & full dispatch -> deliver -> return & restock', () => {
  const catalogue = initialCatalogue();
  const argentina = catalogue.products.find(p => p.id === 'argentina');
  const varM = argentina.variants.find(v => v.size === 'M');
  const varL = argentina.variants.find(v => v.size === 'L');

  let inv = initialInventory(catalogue);
  inv = applyAdjustment(inv, catalogue, {
    locationId: DEFAULT_LOCATION_ID,
    type: 'receive',
    reason: 'new-stock',
    lines: [{ variantId: varM.id, quantity: 10 }, { variantId: varL.id, quantity: 8 }],
  });

  let orders = initialOrdersState();

  // 1. Create & duplicate draft (does not reserve inventory)
  const draftRes = saveDraft(orders, {
    source: 'whatsapp',
    customer: sampleCustomer,
    address: sampleAddress,
    items: [
      { id: 'd1', productId: argentina.id, variantId: varM.id, locationId: DEFAULT_LOCATION_ID, quantity: 2, priceAdjustment: 0, priceAdjustmentReason: '', personalization: { name: 'MESSI', number: '10' } },
      { id: 'd2', productId: argentina.id, variantId: varL.id, locationId: DEFAULT_LOCATION_ID, quantity: 1, priceAdjustment: 0, priceAdjustmentReason: '' },
    ],
    discountTotal: 2000,
    notes: 'WhatsApp inquiry',
  });
  orders = draftRes.state;
  const dupRes = duplicateDraft(orders, draftRes.draft.id);
  orders = dupRes.state;
  assert.equal(orders.drafts.length, 2);
  assert.equal(variantInventoryRow(catalogue, inv, argentina, varM).available, 10);

  // 2. Convert draft to order
  const created = createOrder(orders, inv, catalogue, {
    idempotencyKey: 'ord-1',
    draftId: draftRes.draft.id,
    source: 'whatsapp',
    customer: sampleCustomer,
    address: sampleAddress,
    items: draftRes.draft.items,
    discountTotal: 2000,
    notes: 'Converted from draft',
  });
  orders = created.orders;
  inv = created.inventory;
  const orderId = created.order.id;
  // Totals: (2*65000 + 1*65000) = 195000 merchandise + 2*5000 = 10000 print - 2000 discount + 5000 delivery = 208000
  assert.equal(created.order.merchandiseSubtotal, 195000);
  assert.equal(created.order.personalizationTotal, 10000);
  assert.equal(created.order.total, 208000);
  assert.equal(orders.drafts.length, 1);

  // 3. Record manual dev payment -> reserves inventory & creates personalization job
  const paid = recordManualPayment(orders, inv, catalogue, {
    idempotencyKey: 'pay-1',
    orderId,
    method: 'M-Pesa (manual dev)',
    amount: 208000,
    reference: 'MP-DEV-1',
  });
  orders = paid.orders;
  inv = paid.inventory;

  let rowM = variantInventoryRow(catalogue, inv, argentina, varM);
  assert.equal(rowM.onHand, 10);
  assert.equal(rowM.reserved, 2);
  assert.equal(rowM.available, 8);
  assert.equal(orders.jobs.length, 1);

  // 4. Start processing (does not double-reserve or duplicate job)
  const proc = startProcessingOrder(orders, inv, catalogue, orderId);
  orders = proc.orders;
  inv = proc.inventory;
  assert.equal(variantInventoryRow(catalogue, inv, argentina, varM).reserved, 2);
  assert.equal(orders.jobs.length, 1);

  const jobId = orders.jobs[0].id;
  const order = orders.orders.find(o => o.id === orderId);
  const printedItem = order.items.find(i => !!i.snapshot.personalization);
  const plainItem = order.items.find(i => !i.snapshot.personalization);

  // 5. Personalization gate: cannot dispatch printed item before QC approval
  assert.throws(() => dispatchFulfillment(orders, inv, catalogue, {
    orderId,
    deliveryMethod: 'Courier',
    provider: '',
    trackingReference: 'TRK-1',
    notes: '',
    items: [{ orderItemId: printedItem.id, quantity: 2 }],
  }), OrderError);

  // 6. Partial fulfillment of plain item succeeds
  const part = dispatchFulfillment(orders, inv, catalogue, {
    idempotencyKey: 'ful-part',
    orderId,
    deliveryMethod: 'Courier',
    provider: 'Local rider',
    trackingReference: 'TRK-PART',
    notes: '',
    items: [{ orderItemId: plainItem.id, quantity: 1 }],
  });
  orders = part.orders;
  inv = part.inventory;
  assert.equal(orders.orders.find(o => o.id === orderId).fulfillmentStatus, 'partially-fulfilled');
  assert.equal(variantInventoryRow(catalogue, inv, argentina, varL).onHand, 7);
  assert.equal(variantInventoryRow(catalogue, inv, argentina, varL).reserved, 0);

  // 7. Personalization workflow: start -> rework -> restart -> QC -> approve
  orders = updatePersonalizationJob(orders, { jobId, nextStatus: 'in-progress' });
  orders = updatePersonalizationJob(orders, { jobId, nextStatus: 'rework-required', reworkReason: 'Number slightly crooked' });
  orders = updatePersonalizationJob(orders, { jobId, nextStatus: 'in-progress' });
  orders = updatePersonalizationJob(orders, { jobId, nextStatus: 'quality-check' });
  // Cannot approve without full QC checklist
  assert.throws(() => updatePersonalizationJob(orders, { jobId, nextStatus: 'completed' }), OrderError);
  orders = updatePersonalizationJob(orders, {
    jobId,
    nextStatus: 'completed',
    checklist: {
      correctJersey: true, correctSize: true, correctSpelling: true,
      correctNumber: true, correctPlacement: true, printQualityOk: true, jerseyConditionOk: true,
    },
  });

  // 8. Mark ready & dispatch remaining personalized items
  orders = updateOrderFulfillmentProgress(orders, { orderId, markReady: true });
  const finalDisp = dispatchFulfillment(orders, inv, catalogue, {
    idempotencyKey: 'ful-final',
    orderId,
    deliveryMethod: 'Courier',
    provider: 'Local rider',
    trackingReference: 'TRK-FINAL',
    notes: '',
    items: [{ orderItemId: printedItem.id, quantity: 2 }],
  });
  orders = finalDisp.orders;
  inv = finalDisp.inventory;
  rowM = variantInventoryRow(catalogue, inv, argentina, varM);
  assert.equal(rowM.onHand, 8); // 10 - 2
  assert.equal(rowM.reserved, 0);
  assert.equal(rowM.available, 8);
  assert.equal(orders.orders.find(o => o.id === orderId).fulfillmentStatus, 'dispatched');

  // Duplicate dispatch idempotency key does not deduct twice
  const dupDisp = dispatchFulfillment(orders, inv, catalogue, {
    idempotencyKey: 'ful-final',
    orderId,
    deliveryMethod: 'Courier',
    provider: 'Local rider',
    trackingReference: 'TRK-FINAL',
    notes: '',
    items: [{ orderItemId: printedItem.id, quantity: 2 }],
  });
  assert.equal(variantInventoryRow(catalogue, dupDisp.inventory, argentina, varM).onHand, 8);

  // 9. Mark delivered -> order completed; delivered order cannot be cancelled
  orders = markOrderDelivered(orders, orderId);
  assert.equal(orders.orders.find(o => o.id === orderId).status, 'completed');
  assert.throws(() => cancelOrder(orders, inv, { orderId, reason: 'customer-request' }), OrderError);

  // 10. Create return & restock plain item
  const retRes = createReturnRequest(orders, {
    orderId,
    reason: 'wrong-size',
    explanation: 'Need XL instead',
    items: [{ orderItemId: plainItem.id, quantity: 1 }],
  });
  orders = retRes.orders;
  // Cannot return more than fulfilled
  assert.throws(() => createReturnRequest(orders, {
    orderId,
    reason: 'wrong-size',
    explanation: 'Duplicate',
    items: [{ orderItemId: plainItem.id, quantity: 1 }],
  }), OrderError);

  const insp = updateReturnRequest(orders, inv, {
    returnId: retRes.returnRequest.id,
    status: 'completed',
    inspections: [{ orderItemId: plainItem.id, received: true, condition: 'Unworn', restockDecision: 'restock', inspectionNotes: 'Good' }],
  });
  orders = insp.orders;
  inv = insp.inventory;
  assert.equal(variantInventoryRow(catalogue, inv, argentina, varL).onHand, 8);
  assert.equal(variantInventoryRow(catalogue, inv, argentina, varL).available, 8);
  assert.equal(inv.movements[0].type, 'return-received');
});

test('cancelling an unfulfilled paid order releases reservations, cancels jobs, and flags refund review', () => {
  const catalogue = initialCatalogue();
  const spain = catalogue.products.find(p => p.id === 'spain');
  const varS = spain.variants.find(v => v.size === 'S');

  let inv = initialInventory(catalogue);
  inv = applyAdjustment(inv, catalogue, {
    locationId: DEFAULT_LOCATION_ID,
    type: 'receive',
    reason: 'new-stock',
    lines: [{ variantId: varS.id, quantity: 5 }],
  });

  const created = createOrder(initialOrdersState(), inv, catalogue, {
    source: 'instagram',
    customer: sampleCustomer,
    address: sampleAddress,
    items: [{ id: 'i1', productId: spain.id, variantId: varS.id, locationId: DEFAULT_LOCATION_ID, quantity: 2, priceAdjustment: 0, priceAdjustmentReason: '', personalization: { name: 'PEDRI', number: '8' } }],
    discountTotal: 0,
    payment: { recordNow: true, method: 'Manual dev', reference: 'IG-1' },
  });
  assert.equal(variantInventoryRow(catalogue, created.inventory, spain, varS).available, 3);
  assert.equal(created.orders.jobs[0].status, 'pending');

  const cancelled = cancelOrder(created.orders, created.inventory, {
    orderId: created.order.id,
    reason: 'customer-request',
  });
  const afterRow = variantInventoryRow(catalogue, cancelled.inventory, spain, varS);
  assert.equal(afterRow.available, 5);
  assert.equal(afterRow.reserved, 0);
  assert.equal(cancelled.orders.jobs[0].status, 'cancelled');
  assert.equal(cancelled.orders.orders[0].refundReviewRequired, true);
  assert.equal(cancelled.orders.orders[0].amountRefunded, 0); // never auto-refunded
});

test('local orders repository persists across refresh and enforces revision conflict', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jerseytz-orders-'));
  try {
    const catalogue = initialCatalogue();
    const repo = localOrdersRepository(dir);
    const initial = await repo.read();
    assert.equal(initial.revision, 0);

    const saved = await repo.mutate(0, catalogue, (orders, inv) => {
      const res = saveDraft(orders, {
        source: 'walk-in',
        customer: sampleCustomer,
        address: sampleAddress,
        items: [{ id: 'x1', productId: catalogue.products[0].id, variantId: catalogue.products[0].variants[0].id, locationId: DEFAULT_LOCATION_ID, quantity: 1, priceAdjustment: 0, priceAdjustmentReason: '' }],
        discountTotal: 0,
        notes: 'Walk-in quote',
      });
      return { orders: res.state, inventory: inv };
    });
    assert.equal(saved.orders.revision, 1);

    await assert.rejects(
      () => repo.mutate(0, catalogue, (o, i) => ({ orders: o, inventory: i })),
      error => error instanceof OrderError && error.status === 409,
    );

    const reloaded = await repo.read();
    assert.equal(reloaded.drafts.length, 1);
    assert.equal(reloaded.revision, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
