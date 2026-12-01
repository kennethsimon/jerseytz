import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { initialCatalogue } from '../lib/catalogue/model.ts';
import { DEFAULT_LOCATION_ID, initialInventory } from '../lib/inventory/model.ts';
import { initialOrdersState } from '../lib/orders/model.ts';
import { createOrder } from '../lib/orders/operations.ts';
import {
  initialPaymentsState,
  orderPaymentBalance,
  refundableBalance,
  summarizePayments,
} from '../lib/payments/model.ts';
import {
  createPaymentTransaction,
  createRefundRequest,
  importPaymentStatement,
  PaymentError,
  transitionPaymentStatus,
  transitionRefundStatus,
} from '../lib/payments/operations.ts';
import { localPaymentsRepository } from '../lib/payments/repository.ts';
import {
  calculateDeliveryOptions,
  initialDeliveryState,
  summarizeDelivery,
} from '../lib/delivery/model.ts';
import {
  createShipment,
  DeliveryError,
  recordDeliveryException,
  saveProvider,
  saveRate,
  saveZone,
  transitionShipmentStatus,
} from '../lib/delivery/operations.ts';
import { localDeliveryRepository } from '../lib/delivery/repository.ts';

function makeSampleOrder() {
  const catalogue = initialCatalogue();
  const inv = initialInventory(catalogue);
  const created = createOrder(initialOrdersState(), inv, catalogue, {
    source: 'online',
    customer: { firstName: 'Tulia', lastName: 'Nkomo', phone: '0712 345 678', email: 'tulia@example.tz', isGuest: true },
    address: { method: 'Standard delivery', region: 'Dar es Salaam', district: 'Kinondoni', ward: 'Msasani', street: 'Haile Selassie Rd', building: '', landmark: '', instructions: '', deliveryFee: 5000 },
    items: [{ id: 'i1', productId: 'argentina', variantId: 'argentina-M', locationId: DEFAULT_LOCATION_ID, quantity: 2, priceAdjustment: 0, priceAdjustmentReason: '' }],
    discountTotal: 0,
  });
  return { catalogue, orders: created.orders, order: created.order };
}

test('payments lifecycle: failed attempt, retry without duplicate order, duplicate/overpayment detection, statement import, and refunds', () => {
  const { orders: initOrders, order } = makeSampleOrder();
  // Order total = 2 * 65,000 + 5,000 = 135,000
  assert.equal(order.total, 135000);

  let payments = initialPaymentsState();
  let orders = initOrders;

  // 1. First attempt fails
  let res = createPaymentTransaction(payments, orders, {
    orderId: order.id, method: 'm-pesa', provider: 'selcom', source: 'online', amount: 135000, status: 'pending', providerReference: 'MP-FAIL-1',
  });
  payments = res.payments; orders = res.orders;
  const failedTxId = res.transaction.id;
  const failed = transitionPaymentStatus(payments, orders, { transactionId: failedTxId, nextStatus: 'failed', failureReason: 'Insufficient funds' });
  payments = failed.payments; orders = failed.orders;
  assert.equal(orders.orders[0].paymentStatus, 'failed');

  // 2. Retry succeeds without duplicating order
  res = createPaymentTransaction(payments, orders, {
    idempotencyKey: 'pay-retry-1',
    orderId: order.id, method: 'm-pesa', provider: 'manual', source: 'manual', amount: 135000, status: 'successful', providerReference: 'MP-OK-1',
  });
  payments = res.payments; orders = res.orders;
  const okTxId = res.transaction.id;
  assert.equal(orders.orders.length, 1);
  assert.equal(orders.orders[0].paymentStatus, 'paid');
  assert.equal(orderPaymentBalance(orders.orders[0], payments.transactions, payments.refunds).outstanding, 0);

  // 3. Overpayment without explicit review confirmation is rejected
  assert.throws(() => createPaymentTransaction(payments, orders, {
    orderId: order.id, method: 'm-pesa', source: 'manual', amount: 10000, status: 'successful',
  }), PaymentError);

  // 4. Duplicate provider reference is flagged for review
  const dup = createPaymentTransaction(payments, orders, {
    orderId: order.id, method: 'm-pesa', source: 'manual', amount: 10000, status: 'successful', providerReference: 'MP-OK-1', allowOverpaymentReview: true,
  });
  assert.equal(dup.transaction.duplicateFlag, true);
  assert.equal(dup.transaction.status, 'under-review');

  // 5. CSV Statement import matches MP-OK-1 and flags discrepancy on another row
  const stmt = importPaymentStatement(payments, {
    provider: 'selcom',
    csvText: 'provider_reference,order_reference,amount,date\nMP-OK-1,JTZ-1001,135000,2026-11-30\nMP-UNKNOWN,JTZ-9999,50000,2026-11-30',
  });
  payments = stmt.payments;
  assert.equal(stmt.statement.matchedCount, 1);
  assert.equal(stmt.statement.unmatchedCount, 1);

  // 6. Partial refund -> excessive refund rejected -> approve != completed -> complete updates order
  assert.throws(() => createRefundRequest(payments, orders, {
    transactionId: okTxId, type: 'partial', amount: 150000, reason: 'order-cancelled',
  }), PaymentError);

  const r1 = createRefundRequest(payments, orders, {
    idempotencyKey: 'rfd-1', transactionId: okTxId, type: 'partial', amount: 35000, reason: 'incorrect-item',
  });
  payments = r1.payments;
  const refundId = r1.refund.id;

  // Approving does NOT mark funds returned
  let tr = transitionRefundStatus(payments, orders, { refundId, nextStatus: 'approved' });
  payments = tr.payments; orders = tr.orders;
  assert.equal(orders.orders[0].amountRefunded, 0);

  // Completing updates order refunded total & remaining refundable balance
  tr = transitionRefundStatus(payments, orders, { refundId, nextStatus: 'completed', externalRef: 'RFD-MP-1' });
  payments = tr.payments; orders = tr.orders;
  assert.equal(orders.orders[0].amountRefunded, 35000);
  assert.equal(orders.orders[0].paymentStatus, 'partially-refunded');
  assert.equal(refundableBalance(payments.transactions.find(t => t.id === okTxId), payments.refunds).remaining, 100000);
  assert.equal(summarizePayments(payments).netCollected, 100000);

  // Completed refund is read-only
  assert.throws(() => transitionRefundStatus(payments, orders, { refundId, nextStatus: 'cancelled' }), PaymentError);
});

test('delivery zones, overlap detection, deterministic rate matching, providers, and shipment lifecycle', () => {
  const { orders, order } = makeSampleOrder();
  let del = initialDeliveryState();

  // Create country-wide zone and more specific Dar es Salaam district zone
  const z1 = saveZone(del, {
    name: 'Tanzania Mainland', description: 'Fallback', scope: 'country',
    regions: [], districts: [], wards: [], priority: 1, active: true, methods: ['Standard delivery'], instructions: '',
  });
  del = z1.state;
  const z2 = saveZone(del, {
    name: 'Kinondoni Express', description: 'District zone', scope: 'districts',
    regions: [], districts: ['Kinondoni'], wards: [], priority: 10, active: true, methods: ['Standard delivery', 'Express delivery'], instructions: '',
  });
  del = z2.state;

  // Overlapping district zone with same priority is rejected
  assert.throws(() => saveZone(del, {
    name: 'Kinondoni Conflict', description: '', scope: 'districts',
    regions: [], districts: ['Kinondoni'], wards: [], priority: 10, active: true, methods: ['Standard delivery'], instructions: '',
  }), DeliveryError);

  // Add flat rate and free-delivery rate (>= 100,000 TZS) to Kinondoni
  del = saveRate(del, {
    name: 'Kinondoni Flat', zoneId: z2.zone.id, method: 'Standard delivery', rateType: 'flat', amount: 5000,
    minOrderValue: null, maxOrderValue: null, minQuantity: null, maxQuantity: null, estimate: 'Same day', active: true,
  });
  del = saveRate(del, {
    name: 'Free Delivery 100k+', zoneId: z2.zone.id, method: 'Standard delivery', rateType: 'free', amount: 0,
    minOrderValue: 100000, maxOrderValue: null, minQuantity: null, maxQuantity: null, estimate: '1–2 days', active: true,
  });

  // District zone wins over country zone; subtotal 130,000 qualifies for both flat and free
  const calcHigh = calculateDeliveryOptions(del, { region: 'Dar es Salaam', district: 'Kinondoni', subtotal: 130000, quantity: 2 });
  assert.equal(calcHigh.matchedZone?.id, z2.zone.id);
  assert.equal(calcHigh.eligible.length, 2);
  assert.equal(calcHigh.eligible[0].charge, 0);

  // Subtotal 50,000 -> free delivery ineligible with clear reason
  const calcLow = calculateDeliveryOptions(del, { region: 'Dar es Salaam', district: 'Kinondoni', subtotal: 50000, quantity: 1 });
  assert.equal(calcLow.eligible.length, 1);
  assert.equal(calcLow.ineligible.length, 1);

  // Provider + partial shipment + exception + delivery confirmation
  del = saveProvider(del, {
    name: 'Dar Express Riders', type: 'internal', contactPerson: 'Bakari', contactInfo: '0712000000',
    zoneIds: [z2.zone.id], trackingUrlTemplate: '', active: true, notes: '',
  });
  const providerId = del.providers[0].id;

  const s1 = createShipment(del, orders, {
    orderId: order.id, providerId, trackingReference: 'DER-001',
    items: [{ orderItemId: order.items[0].id, quantity: 1 }],
  });
  del = s1.delivery;

  // Cannot exceed remaining unshipped quantity (1 remaining)
  assert.throws(() => createShipment(del, orders, {
    orderId: order.id, items: [{ orderItemId: order.items[0].id, quantity: 2 }],
  }), DeliveryError);

  del = transitionShipmentStatus(del, { shipmentId: s1.shipment.id, nextStatus: 'dispatched' });
  del = recordDeliveryException(del, { shipmentId: s1.shipment.id, reason: 'customer-unavailable', notes: 'Phone unreachable', nextAttemptDate: '2026-12-01' });
  assert.equal(summarizeDelivery(del).exceptions, 1);

  del = transitionShipmentStatus(del, {
    shipmentId: s1.shipment.id, nextStatus: 'delivered',
    proofOfDelivery: { recipient: 'Tulia Nkomo', notes: 'Signed at gate' },
  });
  assert.equal(summarizeDelivery(del).delivered, 1);
  assert.equal(del.shipments[0].proofOfDelivery?.recipient, 'Tulia Nkomo');
});

test('local payments & delivery repositories persist across refresh and enforce revision locks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jerseytz-paydel-'));
  try {
    const catalogue = initialCatalogue();
    const payRepo = localPaymentsRepository(dir);
    const delRepo = localDeliveryRepository(dir);

    const savedDel = await delRepo.mutate(0, s => ({
      state: saveZone(s, { name: 'Zanzibar', description: '', scope: 'regions', regions: ['Mjini Magharibi'], districts: [], wards: [], priority: 5, active: true, methods: ['Standard delivery'], instructions: '' }).state,
    }));
    assert.equal(savedDel.delivery.revision, 1);
    await assert.rejects(() => delRepo.mutate(0, s => ({ state: s })), err => err instanceof DeliveryError && err.status === 409);

    const reloadedDel = await delRepo.read();
    assert.ok(reloadedDel.zones.some(z => z.name === 'Zanzibar'));

    const initPay = await payRepo.read();
    assert.equal(initPay.revision, 0);
    const savedPay = await payRepo.mutate(0, catalogue, (p, o) => ({ payments: { ...p, settings: { ...p.settings, bankTransferInstructions: 'Dev bank' } }, orders: o }));
    assert.equal(savedPay.payments.revision, 1);
    await assert.rejects(() => payRepo.mutate(0, catalogue, (p, o) => ({ payments: p, orders: o })), err => err instanceof PaymentError && err.status === 409);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
