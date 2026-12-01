import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { initialCatalogue } from '../lib/catalogue/model.ts';
import { initialCustomersState } from '../lib/customers/model.ts';
import { initialDeliveryState } from '../lib/delivery/model.ts';
import { createShipment, transitionShipmentStatus } from '../lib/delivery/operations.ts';
import { initialDiscountsState } from '../lib/discounts/model.ts';
import { recordOrderDiscountRedemptions, saveDiscount } from '../lib/discounts/operations.ts';
import { DEFAULT_LOCATION_ID, initialInventory } from '../lib/inventory/model.ts';
import { initialMarketingState } from '../lib/marketing/model.ts';
import { saveCampaign, saveFlashSale } from '../lib/marketing/operations.ts';
import { initialOrdersState } from '../lib/orders/model.ts';
import { cancelOrder, createOrder } from '../lib/orders/operations.ts';
import { initialPaymentsState } from '../lib/payments/model.ts';
import {
  createPaymentTransaction,
  createRefundRequest,
  transitionPaymentStatus,
  transitionRefundStatus,
} from '../lib/payments/operations.ts';
import { initialStorefrontCmsState } from '../lib/storefront/model.ts';
import {
  computeMetricDelta,
  defaultAnalyticsFilters,
  resolveAnalyticsWindow,
  toEatDateString,
} from '../lib/analytics/metrics.ts';
import { buildFullAnalyticsReport } from '../lib/analytics/engine.ts';
import {
  createBehavioralTracker,
  sanitizeAnalyticsProperties,
  sanitizeSearchQuery,
} from '../lib/analytics/posthog.ts';
import {
  duplicateCustomReportRecord,
  executeCustomReport,
  generatePredefinedReport,
  initialReportsState,
  ReportError,
  saveCustomReportRecord,
  sanitizeSpreadsheetCell,
  serializeFormulaSafeCsv,
  validateCustomReportConfig,
} from '../lib/analytics/reports.ts';
import { localReportsRepository } from '../lib/analytics/repository.ts';

function seedVerifiedStock(catalogue, inv, qty = 20) {
  inv.balances = [];
  inv.configs = [];
  for (const p of catalogue.products) {
    for (const v of p.variants) {
      inv.configs.push({
        variantId: v.id,
        tracked: true,
        lowStockThreshold: 4,
        reorderQuantity: 10,
        policy: 'deny',
        primaryLocationId: DEFAULT_LOCATION_ID,
      });
      inv.balances.push({
        variantId: v.id,
        locationId: DEFAULT_LOCATION_ID,
        onHand: qty,
        reserved: 0,
        unavailable: 0,
        incoming: 0,
        updatedAt: '2026-10-01T08:00:00.000Z',
      });
    }
  }
}

test('EAT timezone boundaries, comparison windows, granularity & zero-denominator delta safety', () => {
  // 22:30 UTC is 01:30 next calendar day in Africa/Dar_es_Salaam (UTC+03:00)
  const lateUtcMs = Date.parse('2026-11-15T22:30:00.000Z');
  assert.equal(toEatDateString(lateUtcMs), '2026-11-16');

  const filters = { ...defaultAnalyticsFilters(), preset: '7d', compare: 'previous-period' };
  const win = resolveAnalyticsWindow(filters, '2026-11-20T12:00:00.000Z');
  assert.equal(win.endYmd, '2026-11-20');
  assert.equal(win.startYmd, '2026-11-14');
  assert.equal(win.days, 7);
  assert.ok(win.comparison);
  assert.equal(win.comparison.endYmd, '2026-11-13');
  assert.equal(win.comparison.startYmd, '2026-11-07');

  // Zero prior period must NEVER divide by zero or invent percentage growth
  assert.equal(computeMetricDelta(150_000, 0, true), null);
  assert.equal(computeMetricDelta(150_000, 100_000, true), 50);
  assert.equal(computeMetricDelta(50_000, 100_000, true), -50);
  assert.equal(computeMetricDelta(150_000, 100_000, false), null);
});

test('sales, payments, refunds, cancelled exclusion & historical COGS coverage (complete, partial, unavailable)', () => {
  const catalogue = initialCatalogue();
  // Set historical cost on 'argentina' ONLY; leave 'arsenal' with cost = null
  const argProd = catalogue.products.find(p => p.id === 'argentina');
  const arsProd = catalogue.products.find(p => p.id === 'chelsea');
  assert.ok(argProd && arsProd);
  argProd.cost = 25_000;
  argProd.personalization.enabled = true;
  argProd.personalization.fee = 5_000;
  arsProd.cost = null;

  const inv = initialInventory(catalogue);
  seedVerifiedStock(catalogue, inv, 25);

  let ordersState = initialOrdersState();
  let paymentsState = initialPaymentsState();

  // Order 1: Paid Argentina jersey (2 units * price, historical unitCost = 25,000) + personalization + delivery
  const c1 = createOrder(ordersState, inv, catalogue, {
    source: 'storefront',
    customer: { firstName: 'Juma', lastName: 'Mwakasege', phone: '0712 111 222', email: 'juma@example.tz', isGuest: false, accountId: 'cust-1' },
    address: { method: 'Standard delivery', region: 'Dar es Salaam', district: 'Kinondoni', ward: 'Mikocheni', street: 'Mwai Kibaki', building: '', landmark: '', instructions: '', deliveryFee: 5000 },
    items: [{
      id: 'l1',
      productId: 'argentina',
      variantId: argProd.variants[0].id,
      locationId: DEFAULT_LOCATION_ID,
      quantity: 2,
      priceAdjustment: 0,
      priceAdjustmentReason: '',
      personalization: { name: 'SECRET NAME', number: '10' },
    }],
    discountTotal: 10_000,
  });
  ordersState = c1.orders;
  const ord1 = ordersState.orders[0];
  ord1.createdAt = '2026-11-18T10:00:00.000Z';
  ord1.paymentStatus = 'paid';
  ord1.amountPaid = ord1.total;
  assert.equal(ord1.items[0].snapshot.unitCost, 25_000);

  // Mutate catalogue cost AFTER order creation — historical COGS must remain 25,000 * 2 = 50,000!
  argProd.cost = 40_000;

  // Record successful payment + pending payment attempt
  const tx1 = createPaymentTransaction(paymentsState, ordersState, {
    orderId: ord1.id,
    method: 'm-pesa',
    provider: 'selcom',
    amount: ord1.total,
    status: 'pending',
  });
  const tr1 = transitionPaymentStatus(tx1.payments, tx1.orders, {
    transactionId: tx1.transaction.id,
    nextStatus: 'successful',
  });
  paymentsState = tr1.payments;
  ordersState = tr1.orders;
  paymentsState.transactions[0].createdAt = '2026-11-18T10:01:00.000Z';
  paymentsState.transactions[0].confirmedAt = '2026-11-18T10:02:00.000Z';

  // Pending attempt that must NOT count toward collected payments
  const txPending = createPaymentTransaction(paymentsState, ordersState, {
    orderId: ord1.id,
    method: 'airtel',
    provider: 'selcom',
    amount: 50_000,
    status: 'pending',
  });
  paymentsState = txPending.payments;
  paymentsState.transactions[0].createdAt = '2026-11-18T10:05:00.000Z';

  // Order 2: Cancelled order — must be excluded from recognized sales & AOV
  const cCancel = createOrder(ordersState, inv, catalogue, {
    source: 'storefront',
    customer: { firstName: 'Cancelled', lastName: 'Buyer', phone: '0755 999 888', email: 'c@example.tz', isGuest: true },
    address: { method: 'Standard', region: 'Arusha', district: 'Arusha Urban', ward: '', street: '', building: '', landmark: '', instructions: '', deliveryFee: 8000 },
    items: [{ id: 'l2', productId: 'argentina', variantId: argProd.variants[0].id, locationId: DEFAULT_LOCATION_ID, quantity: 1, priceAdjustment: 0, priceAdjustmentReason: '' }],
    discountTotal: 0,
  });
  ordersState = cancelOrder(cCancel.orders, inv, {
    orderId: cCancel.order.id,
    reason: 'customer-request',
    notes: 'Changed mind',
  }).orders;
  ordersState.orders[0].createdAt = '2026-11-18T12:00:00.000Z';

  const dataset = {
    catalogue,
    inventory: inv,
    orders: ordersState,
    customers: initialCustomersState(),
    payments: paymentsState,
    delivery: initialDeliveryState(),
    discounts: initialDiscountsState(),
    marketing: initialMarketingState(),
    storefront: initialStorefrontCmsState(),
  };

  const fullComplete = buildFullAnalyticsReport(
    dataset,
    { ...defaultAnalyticsFilters(), preset: '30d' },
    { nowIso: '2026-11-20T12:00:00.000Z' },
  );

  const expectedGross = argProd.price * 2;
  const expectedNetMerch = expectedGross - 10_000;
  const expectedPrint = 10_000; // 5000 * 2
  const expectedDeliv = 5_000;
  const expectedNetSales = expectedNetMerch + expectedPrint + expectedDeliv;

  assert.equal(fullComplete.kpis.ordersCount.value, 1);
  assert.equal(fullComplete.kpis.unitsSold.value, 2);
  assert.equal(fullComplete.kpis.grossSales.value, expectedGross);
  assert.equal(fullComplete.kpis.discounts.value, 10_000);
  assert.equal(fullComplete.kpis.netMerchandiseSales.value, expectedNetMerch);
  assert.equal(fullComplete.kpis.personalizationSales.value, expectedPrint);
  assert.equal(fullComplete.kpis.deliveryRevenue.value, expectedDeliv);
  assert.equal(fullComplete.kpis.netSales.value, expectedNetSales);
  assert.equal(fullComplete.kpis.aov.value, expectedNetSales);
  assert.equal(fullComplete.kpis.collectedPayments.value, ord1.total);
  assert.equal(fullComplete.kpis.cogs.status, 'complete');
  assert.equal(fullComplete.kpis.cogs.value, 50_000); // Historical 25k * 2, NOT mutated 40k * 2!
  assert.equal(fullComplete.kpis.grossProfit.value, (expectedNetMerch + expectedPrint) - 50_000);

  // Personalization privacy check: jersey number #10 appears, personal name "SECRET NAME" NEVER appears
  assert.equal(fullComplete.personalization.popularNumbers[0]?.jerseyNumber, '#10');
  assert.equal(JSON.stringify(fullComplete.personalization).includes('SECRET NAME'), false);

  // Now add Order 3 with 'arsenal' (unitCost = null) -> COGS & Gross Profit become 'partial' (50% line coverage)!
  const cPartial = createOrder(ordersState, inv, catalogue, {
    source: 'whatsapp',
    customer: { firstName: 'Neema', lastName: 'K', phone: '0766 333 444', email: '', isGuest: true },
    address: { method: 'Standard', region: 'Mwanza', district: 'Ilemela', ward: '', street: '', building: '', landmark: '', instructions: '', deliveryFee: 8000 },
    items: [{ id: 'l3', productId: 'chelsea', variantId: arsProd.variants[0].id, locationId: DEFAULT_LOCATION_ID, quantity: 1, priceAdjustment: 0, priceAdjustmentReason: '' }],
    discountTotal: 0,
  });
  ordersState = cPartial.orders;
  ordersState.orders[0].createdAt = '2026-11-19T09:00:00.000Z';
  ordersState.orders[0].paymentStatus = 'paid';
  ordersState.orders[0].amountPaid = ordersState.orders[0].total;
  assert.equal(ordersState.orders[0].items[0].snapshot.unitCost, null);

  dataset.orders = ordersState;
  const fullPartial = buildFullAnalyticsReport(
    dataset,
    { ...defaultAnalyticsFilters(), preset: '30d' },
    { nowIso: '2026-11-20T12:00:00.000Z' },
  );
  assert.equal(fullPartial.kpis.cogs.status, 'partial');
  assert.equal(fullPartial.kpis.cogs.coveragePct, 50);
  assert.equal(fullPartial.kpis.cogs.missingCount, 1);
  // Missing cost on Arsenal must NOT be treated as 0 cost (so COGS stays 50,000 and knownGrossProfit excludes Arsenal revenue)
  assert.equal(fullPartial.kpis.cogs.value, 50_000);
  assert.equal(fullPartial.kpis.grossProfit.value, (expectedNetMerch + expectedPrint) - 50_000);

  // Completed vs requested refunds
  const rReq = createRefundRequest(paymentsState, ordersState, {
    transactionId: tx1.transaction.id,
    type: 'partial',
    amount: 15_000,
    reason: 'returned-merchandise',
    notes: 'Partial refund',
  });
  paymentsState = rReq.payments;
  paymentsState.refunds[0].createdAt = '2026-11-19T10:00:00.000Z';
  dataset.payments = paymentsState;

  // Requested refund should not count as completedRefunds yet
  const beforeComplete = buildFullAnalyticsReport(dataset, { ...defaultAnalyticsFilters(), preset: '30d' }, { nowIso: '2026-11-20T12:00:00.000Z' });
  assert.equal(beforeComplete.kpis.completedRefunds.value, 0);

  paymentsState = transitionRefundStatus(paymentsState, ordersState, { refundId: rReq.refund.id, nextStatus: 'approved' }).payments;
  paymentsState = transitionRefundStatus(paymentsState, ordersState, { refundId: rReq.refund.id, nextStatus: 'completed' }).payments;
  paymentsState.refunds[0].completedAt = '2026-11-19T11:00:00.000Z';
  dataset.payments = paymentsState;

  const afterComplete = buildFullAnalyticsReport(dataset, { ...defaultAnalyticsFilters(), preset: '30d' }, { nowIso: '2026-11-20T12:00:00.000Z' });
  assert.equal(afterComplete.kpis.completedRefunds.value, 15_000);
});

test('football clubs/national teams/leagues, retention cohorts, discounts/campaigns, delivery transit & unpromised on-time', () => {
  const catalogue = initialCatalogue();
  const inv = initialInventory(catalogue);
  seedVerifiedStock(catalogue, inv, 15);
  let ordersState = initialOrdersState();
  let discountsState = initialDiscountsState();
  let marketingState = initialMarketingState();
  let deliveryState = initialDeliveryState();

  const savedDisc = saveDiscount(discountsState, {
    name: 'DAR DERBY 10',
    method: 'code',
    code: 'DERBY10',
    type: 'percentage-order',
    value: 10,
    status: 'active',
    scope: 'all',
    startAt: '2026-11-01T00:00:00.000Z',
    endAt: '2026-11-30T23:59:59.000Z',
  });
  discountsState = savedDisc.state;

  const savedCamp = saveCampaign(marketingState, {
    name: 'Kariakoo Derby Push',
    slug: 'kariakoo-derby',
    type: 'matchday',
    status: 'active',
    discountId: savedDisc.discount.id,
    startAt: '2026-11-01T00:00:00.000Z',
    endAt: '2026-11-30T23:59:59.000Z',
  });
  marketingState = savedCamp.state;

  const savedFs = saveFlashSale(marketingState, {
    name: 'Weekend Kit Drop',
    bannerText: 'Flash drop',
    discountId: savedDisc.discount.id,
    productIds: ['chelsea'],
    startAt: '2026-11-15T00:00:00.000Z',
    endAt: '2026-11-19T23:59:59.000Z',
    showCountdown: true,
    active: true,
  });
  marketingState = savedFs.state;

  const ars = catalogue.products.find(p => p.id === 'chelsea');
  // Prior month order for customer cohort M0 -> M+1 repeat buyer!
  const oOct = createOrder(ordersState, inv, catalogue, {
    source: 'storefront',
    customer: { firstName: 'Asha', lastName: 'M', phone: '0713 555 666', email: 'asha@example.tz', isGuest: false, accountId: 'cust-asha' },
    address: { method: 'Express', region: 'Dar es Salaam', district: 'Ilala', ward: 'Upanga', street: 'uhuru', building: '', landmark: '', instructions: '', deliveryFee: 5000 },
    items: [{ id: 'oct1', productId: 'chelsea', variantId: ars.variants[0].id, locationId: DEFAULT_LOCATION_ID, quantity: 1, priceAdjustment: 0, priceAdjustmentReason: '' }],
    discountTotal: 0,
  });
  ordersState = oOct.orders;
  ordersState.orders[0].createdAt = '2026-10-10T09:00:00.000Z';
  ordersState.orders[0].paymentStatus = 'paid';
  ordersState.orders[0].amountPaid = ordersState.orders[0].total;

  // November repeat order by same customer redeeming DERBY10 during flash sale
  const oNov = createOrder(ordersState, inv, catalogue, {
    source: 'storefront',
    customer: { firstName: 'Asha', lastName: 'M', phone: '0713 555 666', email: 'asha@example.tz', isGuest: false, accountId: 'cust-asha' },
    address: { method: 'Express', region: 'Dar es Salaam', district: 'Ilala', ward: 'Upanga', street: 'uhuru', building: '', landmark: '', instructions: '', deliveryFee: 5000 },
    items: [{ id: 'nov1', productId: 'chelsea', variantId: ars.variants[0].id, locationId: DEFAULT_LOCATION_ID, quantity: 2, priceAdjustment: 0, priceAdjustmentReason: '' }],
    discountTotal: 15_000,
    appliedDiscounts: [{
      discountId: savedDisc.discount.id,
      code: 'DERBY10',
      title: 'DAR DERBY 10',
      type: 'percentage-order',
      merchandiseDiscount: 15_000,
      deliveryDiscount: 0,
    }],
  });
  ordersState = oNov.orders;
  const novOrder = ordersState.orders[0];
  novOrder.createdAt = '2026-11-17T10:00:00.000Z';
  novOrder.paymentStatus = 'paid';
  novOrder.amountPaid = novOrder.total;
  discountsState = recordOrderDiscountRedemptions(discountsState, {
    orderId: novOrder.id,
    orderReference: novOrder.reference,
    customerId: 'cust-asha',
    customerContactKey: 'cust-asha',
    applied: novOrder.appliedDiscounts ?? [],
  });
  discountsState.redemptions[0].createdAt = '2026-11-17T10:00:00.000Z';

  // Create shipment with non-ISO estimatedDelivery ("1–2 days") -> transit hours calculated, onTimeRate stays null!
  const sh1 = createShipment(deliveryState, ordersState, {
    orderId: novOrder.id,
    providerId: deliveryState.providers[0].id,
    estimatedDelivery: '1–2 business days',
  });
  deliveryState = sh1.delivery;
  deliveryState = transitionShipmentStatus(deliveryState, { shipmentId: sh1.shipment.id, nextStatus: 'dispatched' });
  deliveryState = transitionShipmentStatus(deliveryState, {
    shipmentId: sh1.shipment.id,
    nextStatus: 'delivered',
    proofOfDelivery: { recipient: 'Asha', notes: 'Signed' },
  });
  deliveryState.shipments[0].createdAt = '2026-11-17T11:00:00.000Z';
  deliveryState.shipments[0].dispatchedAt = '2026-11-17T12:00:00.000Z';
  deliveryState.shipments[0].deliveredAt = '2026-11-17T16:00:00.000Z'; // 4.0h transit

  const dataset = {
    catalogue,
    inventory: inv,
    orders: ordersState,
    customers: initialCustomersState(),
    payments: initialPaymentsState(),
    delivery: deliveryState,
    discounts: discountsState,
    marketing: marketingState,
    storefront: initialStorefrontCmsState(),
  };

  const report = buildFullAnalyticsReport(
    dataset,
    { ...defaultAnalyticsFilters(), preset: '30d' },
    { nowIso: '2026-11-20T12:00:00.000Z' },
  );

  // Returning customer rate = 100% (Asha bought in Oct and Nov)
  assert.equal(report.kpis.returningCustomerRate.value, 100);
  const octCohort = report.customers.cohorts.find(c => c.cohortMonth === '2026-10');
  assert.ok(octCohort);
  assert.equal(octCohort.size, 1);
  assert.equal(octCohort.activeByOffset[1], 1); // Active in M+1 (2026-11)

  // Football club & Premier League attribution
  const arsClub = report.football.clubs.find(c => c.teamId === ars.teamId);
  assert.ok(arsClub && arsClub.unitsSold === 2);
  const epl = report.football.leagues.find(l => l.leagueId === 'premier-league');
  assert.ok(epl && epl.unitsSold === 2);

  // Marketing & discount attribution
  const campPerf = report.marketing.campaigns.find(c => c.id === savedCamp.campaign.id);
  assert.equal(campPerf?.attributedOrders, 1);
  const fsPerf = report.marketing.flashSales.find(f => f.id === savedFs.flashSale.id);
  assert.equal(fsPerf?.unitsSoldDuringWindow, 2);

  // Delivery transit = 4h, onTimeRate = null because estimatedDelivery is "1–2 business days" (not ISO date)
  assert.equal(report.delivery.avgTransitHours, 4);
  assert.equal(report.delivery.onTimeRate, null);

  // Inventory turnover is null when catalogue costs are incomplete
  assert.equal(report.inventory.inventoryTurnover, null);
  assert.ok(report.inventory.sellThroughPct !== null && report.inventory.sellThroughPct > 0);
});

test('report total parity, formula-safe CSV escaping, custom report validation & repository lockfile persistence', async () => {
  const catalogue = initialCatalogue();
  const inv = initialInventory(catalogue);
  seedVerifiedStock(catalogue, inv, 10);
  let ordersState = initialOrdersState();
  const p0 = catalogue.products[0];

  const created = createOrder(ordersState, inv, catalogue, {
    source: 'storefront',
    customer: { firstName: 'Baraka', lastName: 'S', phone: '0788 100 200', email: '', isGuest: true },
    address: { method: 'Standard', region: 'Dodoma', district: 'Dodoma Urban', ward: '', street: '', building: '', landmark: '', instructions: '', deliveryFee: 7000 },
    items: [{ id: 'p01', productId: p0.id, variantId: p0.variants[0].id, locationId: DEFAULT_LOCATION_ID, quantity: 1, priceAdjustment: 0, priceAdjustmentReason: '' }],
    discountTotal: 0,
  });
  ordersState = created.orders;
  ordersState.orders[0].createdAt = '2026-11-18T08:00:00.000Z';
  ordersState.orders[0].paymentStatus = 'paid';
  ordersState.orders[0].amountPaid = ordersState.orders[0].total;

  const dataset = {
    catalogue,
    inventory: inv,
    orders: ordersState,
    customers: initialCustomersState(),
    payments: initialPaymentsState(),
    delivery: initialDeliveryState(),
    discounts: initialDiscountsState(),
    marketing: initialMarketingState(),
    storefront: initialStorefrontCmsState(),
  };

  const nowIso = '2026-11-20T12:00:00.000Z';
  const filters = { ...defaultAnalyticsFilters(), preset: '30d', granularity: 'day' };
  const analytics = buildFullAnalyticsReport(dataset, filters, { nowIso });
  const dailyReport = generatePredefinedReport('daily-sales', dataset, filters, nowIso);

  const reportSumNet = dailyReport.rows.reduce((s, r) => s + Number(r.netSales ?? 0), 0);
  assert.equal(reportSumNet, analytics.kpis.netSales.value);

  // Spreadsheet formula injection protection
  assert.equal(sanitizeSpreadsheetCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(sanitizeSpreadsheetCell("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
  assert.equal(sanitizeSpreadsheetCell('-2+3'), "'-2+3");
  assert.equal(sanitizeSpreadsheetCell('@malicious'), "'@malicious");
  assert.equal(sanitizeSpreadsheetCell(-2500), '-2500'); // Genuine numeric negative is preserved!

  const csv = serializeFormulaSafeCsv(
    [{ key: 'name', label: 'Customer' }, { key: 'spend', label: 'Spend' }],
    [{ name: '=HYPERLINK("http://evil")', spend: 85000 }],
  );
  assert.ok(csv.includes('"\'=HYPERLINK(""http://evil"")",85000'));

  // Custom report builder rejects invalid dimension/metric pairings
  assert.throws(
    () => validateCustomReportConfig({ name: 'Bad Join', dataSource: 'inventory', dimension: 'payment_method', metrics: ['available_stock'] }),
    ReportError,
  );
  assert.throws(
    () => validateCustomReportConfig({ name: 'Empty Metrics', dataSource: 'orders', dimension: 'region', metrics: ['invalid_metric'] }),
    ReportError,
  );

  // Custom report execution & repository persistence
  const tempDir = await mkdtemp(join(tmpdir(), 'jerseytz-reports-test-'));
  try {
    const repo = localReportsRepository(tempDir);
    const initial = await repo.read();
    assert.equal(initial.revision, 0);

    const saved = await repo.mutate(0, st => {
      const res = saveCustomReportRecord(st, {
        name: 'Dodoma Check',
        dataSource: 'orders',
        dimension: 'region',
        metrics: ['count', 'net_sales'],
        preset: '30d',
      });
      return { state: res.state, meta: { id: res.report.id } };
    });
    assert.equal(saved.reports.revision, 1);
    assert.equal(saved.reports.savedReports.length, 1);

    const dup = duplicateCustomReportRecord(saved.reports, saved.reports.savedReports[0].id);
    assert.equal(dup.state.savedReports.length, 2);

    const customExec = executeCustomReport(saved.reports.savedReports[0], dataset, nowIso);
    assert.equal(customExec.rows[0].dimension, 'Dodoma');
    assert.equal(customExec.rows[0].net_sales, ordersState.orders[0].total);

    // Stale revision rejected with 409
    await assert.rejects(() => repo.mutate(0, st => ({ state: st })), /changed in another tab/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('PostHog behavioural tracker strips PII, redacts search strings, gates unconfigured env & deduplicates events', () => {
  const cleanProps = sanitizeAnalyticsProperties({
    product_id: 'simba-home',
    size: 'L',
    currency: 'TZS',
    phone: '+255712345678',
    email: 'fan@example.tz',
    custom_name: 'SAMATTA',
    street: 'Samora Ave',
    token: 'secret-jwt',
    search_query: 'simba jersey call 0712 345 678 or fan@example.tz',
  });

  assert.equal(cleanProps.product_id, 'simba-home');
  assert.equal(cleanProps.size, 'L');
  assert.equal('phone' in cleanProps, false);
  assert.equal('email' in cleanProps, false);
  assert.equal('custom_name' in cleanProps, false);
  assert.equal('street' in cleanProps, false);
  assert.equal('token' in cleanProps, false);
  assert.equal(cleanProps.search_query, 'simba jersey call [redacted-phone] or [redacted-email]');
  assert.equal(sanitizeSearchQuery('contact me at test@domain.com'), 'contact me at [redacted-email]');

  // Unconfigured tracker drops all events cleanly
  const disabledTracker = createBehavioralTracker({ enabled: false });
  assert.equal(disabledTracker.recordPageView('/products/arsenal'), false);

  // Enabled tracker emits sanitized properties and deduplicates identical bursts
  const captured = [];
  let identifiedId = null;
  const activeTracker = createBehavioralTracker({
    enabled: true,
    dedupeWindowMs: 5000,
    transport: {
      capture: (ev, props) => captured.push({ ev, props }),
      identify: id => { identifiedId = id; },
      reset: () => { identifiedId = null; },
    },
  });

  assert.equal(activeTracker.capture('product_viewed', { product_id: 'arsenal', custom_name: 'SAKA', phone: '0711000111' }), true);
  // Duplicate emission inside dedupe window is suppressed
  assert.equal(activeTracker.capture('product_viewed', { product_id: 'arsenal', custom_name: 'SAKA', phone: '0711000111' }), false);
  assert.equal(captured.length, 1);
  assert.deepEqual(captured[0], { ev: 'product_viewed', props: { product_id: 'arsenal' } });

  // Email cannot be passed as opaque customer identifier
  assert.equal(activeTracker.identifyAuthenticatedCustomer('leak@example.com'), false);
  assert.equal(activeTracker.identifyAuthenticatedCustomer('cust_opaque_99'), true);
  assert.equal(identifiedId, 'cust_opaque_99');
  activeTracker.resetIdentity();
  assert.equal(identifiedId, null);
});
