import { collectionProducts, type Catalogue, type ManagedProduct } from '../catalogue/model.ts';
import { evaluateSegment, type CustomersState } from '../customers/model.ts';
import type { DeliveryState } from '../delivery/model.ts';
import type { DiscountsState } from '../discounts/model.ts';
import { variantInventoryRow, type InventoryState } from '../inventory/model.ts';
import {
  countCampaignAttributedOrders,
  effectiveCampaignStatus,
  type MarketingState,
} from '../marketing/model.ts';
import {
  lineEffectiveUnitPrice,
  type AdminOrder,
  type AdminOrderItem,
  type OrdersState,
} from '../orders/model.ts';
import type { PaymentsState } from '../payments/model.ts';
import type { StorefrontCmsState } from '../storefront/model.ts';
import {
  buildTimeBuckets,
  makeMetric,
  resolveAnalyticsWindow,
  type AnalyticsFilters,
  type CompletenessMetric,
  type ResolvedWindow,
} from './metrics.ts';

export type AnalyticsDataset = {
  catalogue: Catalogue;
  inventory: InventoryState;
  orders: OrdersState;
  customers: CustomersState;
  payments: PaymentsState;
  delivery: DeliveryState;
  discounts: DiscountsState;
  marketing: MarketingState;
  storefront: StorefrontCmsState;
};

export function isRecognizedOrder(order: AdminOrder): boolean {
  if (order.status === 'cancelled') return false;
  return (
    order.paymentStatus === 'paid' ||
    order.paymentStatus === 'partially-refunded' ||
    order.paymentStatus === 'refunded'
  );
}

function customerIdentityKey(order: AdminOrder): string {
  if (order.customer.accountId) return `acc:${order.customer.accountId}`;
  const digits = order.customer.phone.replace(/\D/g, '');
  return digits ? `tel:${digits.slice(-9)}` : `ord:${order.id}`;
}

function itemMatchesFilters(
  item: AdminOrderItem,
  product: ManagedProduct | undefined,
  catalogue: Catalogue,
  filters: AnalyticsFilters,
): boolean {
  if (filters.productId && item.snapshot.productId !== filters.productId) return false;
  if (filters.size && item.snapshot.size !== filters.size) return false;
  if (filters.season && item.snapshot.season !== filters.season) return false;
  if (filters.locationId && item.locationId !== filters.locationId) return false;
  if (filters.category && product?.category !== filters.category) return false;
  if (filters.teamId && product?.teamId !== filters.teamId) return false;
  if (filters.brandId && product?.brandId !== filters.brandId) return false;
  if (filters.leagueId) {
    const team = catalogue.teams.find(t => t.id === product?.teamId);
    if (team?.leagueId !== filters.leagueId) return false;
  }
  if (filters.collectionId) {
    const col = catalogue.collections.find(c => c.id === filters.collectionId);
    if (!col || !product || !collectionProducts(col, catalogue).some(p => p.id === product.id))
      return false;
  }
  return true;
}

function orderMatchesOrderLevelFilters(
  order: AdminOrder,
  data: AnalyticsDataset,
  filters: AnalyticsFilters,
  segmentMemberPhones: Set<string> | null,
): boolean {
  if (filters.source && order.source !== filters.source) return false;
  if (filters.region && order.address.region.toLowerCase() !== filters.region.toLowerCase())
    return false;
  if (
    filters.deliveryMethod &&
    order.address.method.toLowerCase() !== filters.deliveryMethod.toLowerCase()
  )
    return false;
  if (filters.paymentMethod) {
    const hasTx = data.payments.transactions.some(
      t => t.orderId === order.id && t.method === filters.paymentMethod,
    );
    const hasManual = order.payments.some(p =>
      p.method.toLowerCase().includes(filters.paymentMethod.toLowerCase()),
    );
    if (!hasTx && !hasManual) return false;
  }
  if (segmentMemberPhones) {
    const digits = order.customer.phone.replace(/\D/g, '').slice(-9);
    const matched =
      (order.customer.accountId && segmentMemberPhones.has(`id:${order.customer.accountId}`)) ||
      (digits && segmentMemberPhones.has(`tel:${digits}`));
    if (!matched) return false;
  }
  const hasItemFilter = !!(
    filters.productId ||
    filters.category ||
    filters.collectionId ||
    filters.teamId ||
    filters.leagueId ||
    filters.brandId ||
    filters.size ||
    filters.season ||
    filters.locationId
  );
  if (hasItemFilter) {
    return order.items.some(it => {
      const prod = data.catalogue.products.find(p => p.id === it.snapshot.productId);
      return itemMatchesFilters(it, prod, data.catalogue, filters);
    });
  }
  return true;
}

type PeriodRollup = {
  ordersCount: number;
  unitsSold: number;
  grossMerchandiseSales: number;
  merchandiseDiscounts: number;
  merchandiseReturns: number;
  netMerchandiseSales: number;
  personalizationSales: number;
  deliveryRevenue: number;
  netSales: number;
  collectedPayments: number;
  completedRefunds: number;
  netCollectedPayments: number;
  knownProviderFees: number;
  missingFeeTxCount: number;
  knownCogs: number;
  coveredNetRevenue: number;
  knownGrossProfit: number;
  totalSoldLineCount: number;
  knownCostLineCount: number;
  missingCostLineCount: number;
  purchasingCustomers: number;
  returningCustomers: number;
  newCustomers: number;
};

function computePeriodRollup(
  data: AnalyticsDataset,
  startMs: number,
  endMs: number,
  filters: AnalyticsFilters,
  segmentMembers: Set<string> | null,
  firstOrderTimeByCustomer: Map<string, number>,
): PeriodRollup {
  const prodMap = new Map(data.catalogue.products.map(p => [p.id, p]));
  const hasItemFilter = !!(
    filters.productId ||
    filters.category ||
    filters.collectionId ||
    filters.teamId ||
    filters.leagueId ||
    filters.brandId ||
    filters.size ||
    filters.season ||
    filters.locationId
  );

  let ordersCount = 0;
  let unitsSold = 0;
  let grossMerchandiseSales = 0;
  let merchandiseDiscounts = 0;
  let personalizationSales = 0;
  let deliveryRevenue = 0;
  let knownCogs = 0;
  let coveredNetRevenue = 0;
  let totalSoldLineCount = 0;
  let knownCostLineCount = 0;
  let missingCostLineCount = 0;

  const activeBuyers = new Set<string>();
  const returningBuyers = new Set<string>();
  const newBuyers = new Set<string>();

  for (const order of data.orders.orders) {
    if (!isRecognizedOrder(order)) continue;
    const t = Date.parse(order.createdAt);
    if (Number.isNaN(t) || t < startMs || t > endMs) continue;
    if (!orderMatchesOrderLevelFilters(order, data, filters, segmentMembers)) continue;

    const matchingItems = hasItemFilter
      ? order.items.filter(it =>
          itemMatchesFilters(it, prodMap.get(it.snapshot.productId), data.catalogue, filters),
        )
      : order.items;
    if (!matchingItems.length) continue;

    ordersCount += 1;
    const cKey = customerIdentityKey(order);
    activeBuyers.add(cKey);
    const firstAt = firstOrderTimeByCustomer.get(cKey) ?? t;
    if (firstAt < startMs) returningBuyers.add(cKey);
    else if (firstAt >= startMs && firstAt <= endMs) newBuyers.add(cKey);

    const fullOrderMerch = order.items.reduce(
      (s, it) => s + lineEffectiveUnitPrice(it.snapshot) * it.quantity,
      0,
    );
    let orderScopedMerch = 0;
    let orderScopedPrint = 0;

    for (const it of matchingItems) {
      const unitEff = lineEffectiveUnitPrice(it.snapshot);
      const lineMerch = unitEff * it.quantity;
      const linePrint = (it.snapshot.personalization?.fee ?? 0) * it.quantity;
      orderScopedMerch += lineMerch;
      orderScopedPrint += linePrint;
      unitsSold += it.quantity;
      totalSoldLineCount += 1;

      const netKeptQty = Math.max(0, it.quantity - it.returnedQuantity);
      // Allocate proportional order discount to line for accurate covered net revenue
      const lineShare = fullOrderMerch > 0 ? lineMerch / fullOrderMerch : 0;
      const allocDisc = Math.round(order.discountTotal * lineShare);
      const lineNetRev =
        Math.max(0, unitEff * netKeptQty - allocDisc) +
        (it.snapshot.personalization?.fee ?? 0) * netKeptQty;

      if (typeof it.snapshot.unitCost === 'number') {
        knownCostLineCount += 1;
        knownCogs += it.snapshot.unitCost * netKeptQty;
        coveredNetRevenue += lineNetRev;
      } else {
        missingCostLineCount += 1;
      }
    }

    const shareRatio =
      !hasItemFilter || fullOrderMerch === 0 ? 1 : orderScopedMerch / fullOrderMerch;
    grossMerchandiseSales += orderScopedMerch;
    personalizationSales += orderScopedPrint;
    merchandiseDiscounts += Math.round(order.discountTotal * shareRatio);
    if (!hasItemFilter) deliveryRevenue += order.deliveryFee;
  }

  // Returns attributed by return completion/request timestamp using historical item snapshots
  let merchandiseReturns = 0;
  for (const ret of data.orders.returns) {
    if (!['received', 'inspected', 'completed'].includes(ret.status)) continue;
    const rt = Date.parse(ret.completedAt ?? ret.requestedAt);
    if (Number.isNaN(rt) || rt < startMs || rt > endMs) continue;
    const parentOrder = data.orders.orders.find(o => o.id === ret.orderId);
    if (!parentOrder || !orderMatchesOrderLevelFilters(parentOrder, data, filters, segmentMembers))
      continue;
    for (const rItem of ret.items) {
      const origLine = parentOrder.items.find(l => l.id === rItem.orderItemId);
      if (!origLine) continue;
      if (
        hasItemFilter &&
        !itemMatchesFilters(
          origLine,
          prodMap.get(origLine.snapshot.productId),
          data.catalogue,
          filters,
        )
      )
        continue;
      merchandiseReturns += lineEffectiveUnitPrice(origLine.snapshot) * rItem.quantity;
    }
  }

  // Collected payments attributed by confirmation timestamp
  let collectedPayments = 0;
  let knownProviderFees = 0;
  let missingFeeTxCount = 0;
  const txCoveredOrderIds = new Set<string>();

  for (const tx of data.payments.transactions) {
    txCoveredOrderIds.add(tx.orderId);
    if (tx.status !== 'successful') continue;
    const pt = Date.parse(tx.confirmedAt ?? tx.createdAt);
    if (Number.isNaN(pt) || pt < startMs || pt > endMs) continue;
    if (filters.paymentMethod && tx.method !== filters.paymentMethod) continue;
    const ord = data.orders.orders.find(o => o.id === tx.orderId);
    if (ord && !orderMatchesOrderLevelFilters(ord, data, filters, segmentMembers)) continue;
    collectedPayments += tx.amount;
    if (typeof tx.providerFee === 'number') knownProviderFees += tx.providerFee;
    else missingFeeTxCount += 1;
  }

  // Also include manual order-embedded payments for orders created before Phase 11.6 transaction ledger
  for (const ord of data.orders.orders) {
    if (txCoveredOrderIds.has(ord.id) || ord.status === 'cancelled') continue;
    if (!orderMatchesOrderLevelFilters(ord, data, filters, segmentMembers)) continue;
    for (const p of ord.payments) {
      const pt = Date.parse(p.recordedAt);
      if (Number.isNaN(pt) || pt < startMs || pt > endMs) continue;
      collectedPayments += p.amount;
    }
  }

  // Completed refunds attributed by completedAt timestamp
  let completedRefunds = 0;
  for (const rfd of data.payments.refunds) {
    if (rfd.status !== 'completed') continue;
    const rt = Date.parse(rfd.completedAt ?? rfd.updatedAt);
    if (Number.isNaN(rt) || rt < startMs || rt > endMs) continue;
    if (filters.paymentMethod && rfd.method !== filters.paymentMethod) continue;
    const ord = data.orders.orders.find(o => o.id === rfd.orderId);
    if (ord && !orderMatchesOrderLevelFilters(ord, data, filters, segmentMembers)) continue;
    completedRefunds += rfd.amount;
  }

  const netMerchandiseSales = Math.max(
    0,
    grossMerchandiseSales - merchandiseDiscounts - merchandiseReturns,
  );
  const netSales = netMerchandiseSales + personalizationSales + deliveryRevenue;
  const netCollectedPayments = Math.max(0, collectedPayments - completedRefunds);
  const knownGrossProfit = coveredNetRevenue - knownCogs;

  return {
    ordersCount,
    unitsSold,
    grossMerchandiseSales,
    merchandiseDiscounts,
    merchandiseReturns,
    netMerchandiseSales,
    personalizationSales,
    deliveryRevenue,
    netSales,
    collectedPayments,
    completedRefunds,
    netCollectedPayments,
    knownProviderFees,
    missingFeeTxCount,
    knownCogs,
    coveredNetRevenue,
    knownGrossProfit,
    totalSoldLineCount,
    knownCostLineCount,
    missingCostLineCount,
    purchasingCustomers: activeBuyers.size,
    returningCustomers: returningBuyers.size,
    newCustomers: newBuyers.size,
  };
}

export type TimeSeriesBucketPoint = {
  key: string;
  label: string;
  startYmd: string;
  endYmd: string;
  grossSales: number;
  discounts: number;
  returns: number;
  netSales: number;
  collectedPayments: number;
  refunds: number;
  grossProfit: number | null;
  cogs: number | null;
  orders: number;
  units: number;
  aov: number;
  personalizationRevenue: number;
  shipments: number;
  newCustomers: number;
  returningCustomers: number;
  comparisonNetSales: number | null;
  comparisonOrders: number | null;
  comparisonCollected: number | null;
};

export type DataQualityIssue = {
  id: string;
  category: string;
  title: string;
  count: number;
  description: string;
  href: string;
};

export function computeDataQualityReport(data: AnalyticsDataset): DataQualityIssue[] {
  const issues: DataQualityIssue[] = [];
  const missingCostItems = data.orders.orders
    .filter(isRecognizedOrder)
    .flatMap(o => o.items)
    .filter(it => typeof it.snapshot.unitCost !== 'number').length;
  if (missingCostItems > 0) {
    issues.push({
      id: 'dq-missing-historical-cost',
      category: 'Finance',
      title: 'Order items without historical unit cost',
      count: missingCostItems,
      description:
        'Gross profit & margin exclude lines without recorded unit cost at purchase time.',
      href: '/admin/products',
    });
  }

  const missingProdCost = data.catalogue.products.filter(p => p.cost === null).length;
  if (missingProdCost > 0) {
    issues.push({
      id: 'dq-missing-catalogue-cost',
      category: 'Inventory & Finance',
      title: 'Catalogue products missing unit cost',
      count: missingProdCost,
      description:
        'Add verified cost per jersey so future orders and inventory valuation achieve 100% coverage.',
      href: '/admin/products',
    });
  }

  const missingSkus = data.catalogue.products
    .flatMap(p => p.variants)
    .filter(v => !v.sku.trim()).length;
  if (missingSkus > 0) {
    issues.push({
      id: 'dq-missing-sku',
      category: 'Catalogue',
      title: 'Product variants missing SKU',
      count: missingSkus,
      description:
        'Every variant should have a unique SKU for stock movement and fulfillment tracking.',
      href: '/admin/products',
    });
  }

  const guestUnlinkedOrders = data.orders.orders.filter(o => !o.customer.accountId).length;
  if (guestUnlinkedOrders > 0) {
    issues.push({
      id: 'dq-guest-orders',
      category: 'Customers',
      title: 'Orders without linked customer account ID',
      count: guestUnlinkedOrders,
      description:
        'Guest orders group by normalized phone in local development; link accounts for verified identity.',
      href: '/admin/customers',
    });
  }

  const unreconciledTx = data.payments.transactions.filter(
    t => t.status === 'successful' && !t.reconciliationReference.trim(),
  ).length;
  if (unreconciledTx > 0) {
    issues.push({
      id: 'dq-unreconciled-payments',
      category: 'Payments',
      title: 'Successful payments without reconciliation reference',
      count: unreconciledTx,
      description: 'Match provider settlement statements to confirm external payout references.',
      href: '/admin/payments/reconciliation',
    });
  }

  const missingDeliveryTimestamps = data.delivery.shipments.filter(
    s => s.status === 'delivered' && (!s.dispatchedAt || !s.deliveredAt),
  ).length;
  if (missingDeliveryTimestamps > 0) {
    issues.push({
      id: 'dq-shipment-timestamps',
      category: 'Delivery',
      title: 'Delivered shipments missing dispatch/delivery timestamps',
      count: missingDeliveryTimestamps,
      description: 'Excluded from average transit duration calculations.',
      href: '/admin/delivery/shipments',
    });
  }

  const unverifiedVariants = data.catalogue.products
    .flatMap(p => p.variants.map(v => variantInventoryRow(data.catalogue, data.inventory, p, v)))
    .filter(r => r.tracked && !r.verified).length;
  if (unverifiedVariants > 0) {
    issues.push({
      id: 'dq-unverified-inventory',
      category: 'Inventory',
      title: 'Tracked variants without verified stock count / movement history',
      count: unverifiedVariants,
      description:
        'Initialize stock balances so sell-through, aging and valuation cover all variants.',
      href: '/admin/inventory/adjustments/new',
    });
  }

  const unattributedCampaigns = data.marketing.campaigns.filter(
    c => c.status !== 'archived' && !c.discountId && !c.utmCampaign.trim(),
  ).length;
  if (unattributedCampaigns > 0) {
    issues.push({
      id: 'dq-unattributed-campaigns',
      category: 'Marketing',
      title: 'Campaigns without discount link or UTM campaign tag',
      count: unattributedCampaigns,
      description: 'Attach a discount code or utm_campaign parameter to measure attributed orders.',
      href: '/admin/marketing/campaigns',
    });
  }

  return issues;
}

export function buildFullAnalyticsReport(
  data: AnalyticsDataset,
  filters: AnalyticsFilters,
  options?: { slowMovingDays?: number; nowIso?: string },
) {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const nowMs = Date.parse(nowIso);
  const win: ResolvedWindow = resolveAnalyticsWindow(filters, nowIso);
  const hasCmp = win.comparison.enabled;

  // Resolve customer segment filter if selected
  let segmentMembers: Set<string> | null = null;
  if (filters.segmentId) {
    const seg = data.customers.segments.find(s => s.id === filters.segmentId);
    if (seg) {
      segmentMembers = new Set<string>();
      const matched = evaluateSegment(
        seg,
        data.customers,
        data.orders.orders,
        data.orders.returns,
        data.catalogue,
        nowMs,
      );
      for (const c of matched) {
        segmentMembers.add(`id:${c.id}`);
        const d = c.phone.replace(/\D/g, '').slice(-9);
        if (d) segmentMembers.add(`tel:${d}`);
      }
    }
  }

  // Compute earliest recognized order timestamp per customer across all history
  const firstOrderTimeByCustomer = new Map<string, number>();
  for (const ord of data.orders.orders) {
    if (!isRecognizedOrder(ord)) continue;
    const t = Date.parse(ord.createdAt);
    if (Number.isNaN(t)) continue;
    const key = customerIdentityKey(ord);
    const prev = firstOrderTimeByCustomer.get(key);
    if (prev === undefined || t < prev) firstOrderTimeByCustomer.set(key, t);
  }

  const cur = computePeriodRollup(
    data,
    win.startMs,
    win.endMs,
    filters,
    segmentMembers,
    firstOrderTimeByCustomer,
  );
  const prev = hasCmp
    ? computePeriodRollup(
        data,
        win.comparison.startMs,
        win.comparison.endMs,
        filters,
        segmentMembers,
        firstOrderTimeByCustomer,
      )
    : null;

  const costCovPct =
    cur.totalSoldLineCount > 0
      ? Math.round((cur.knownCostLineCount / cur.totalSoldLineCount) * 100)
      : 100;
  const costStatus =
    cur.totalSoldLineCount === 0
      ? 'not-applicable'
      : cur.knownCostLineCount === 0
        ? 'unavailable'
        : cur.missingCostLineCount > 0
          ? 'partial'
          : 'complete';

  const prevCostValid = prev && prev.knownCostLineCount > 0;
  const curAov = cur.ordersCount > 0 ? Math.round(cur.netSales / cur.ordersCount) : 0;
  const prevAov =
    prev && prev.ordersCount > 0 ? Math.round(prev.netSales / prev.ordersCount) : null;
  const curRetRate =
    cur.purchasingCustomers > 0 ? (cur.returningCustomers / cur.purchasingCustomers) * 100 : 0;
  const prevRetRate =
    prev && prev.purchasingCustomers > 0
      ? (prev.returningCustomers / prev.purchasingCustomers) * 100
      : null;

  const curMargin =
    cur.knownCostLineCount > 0 && cur.coveredNetRevenue > 0
      ? (cur.knownGrossProfit / cur.coveredNetRevenue) * 100
      : null;
  const prevMargin =
    prevCostValid && prev!.coveredNetRevenue > 0
      ? (prev!.knownGrossProfit / prev!.coveredNetRevenue) * 100
      : null;

  const kpis: Record<string, CompletenessMetric> = {
    grossSales: makeMetric(cur.grossMerchandiseSales, prev?.grossMerchandiseSales ?? null, hasCmp),
    discounts: makeMetric(cur.merchandiseDiscounts, prev?.merchandiseDiscounts ?? null, hasCmp),
    returns: makeMetric(cur.merchandiseReturns, prev?.merchandiseReturns ?? null, hasCmp),
    netMerchandiseSales: makeMetric(
      cur.netMerchandiseSales,
      prev?.netMerchandiseSales ?? null,
      hasCmp,
    ),
    personalizationSales: makeMetric(
      cur.personalizationSales,
      prev?.personalizationSales ?? null,
      hasCmp,
    ),
    deliveryRevenue: makeMetric(cur.deliveryRevenue, prev?.deliveryRevenue ?? null, hasCmp),
    netSales: makeMetric(cur.netSales, prev?.netSales ?? null, hasCmp),
    collectedPayments: makeMetric(cur.collectedPayments, prev?.collectedPayments ?? null, hasCmp),
    completedRefunds: makeMetric(cur.completedRefunds, prev?.completedRefunds ?? null, hasCmp),
    netCollectedPayments: makeMetric(
      cur.netCollectedPayments,
      prev?.netCollectedPayments ?? null,
      hasCmp,
    ),
    ordersCount: makeMetric(cur.ordersCount, prev?.ordersCount ?? null, hasCmp),
    unitsSold: makeMetric(cur.unitsSold, prev?.unitsSold ?? null, hasCmp),
    aov: makeMetric(curAov, prevAov, hasCmp),
    purchasingCustomers: makeMetric(
      cur.purchasingCustomers,
      prev?.purchasingCustomers ?? null,
      hasCmp,
    ),
    returningCustomerRate: makeMetric(curRetRate, prevRetRate, hasCmp),
    cogs: makeMetric(
      costStatus === 'unavailable' ? null : cur.knownCogs,
      prevCostValid ? prev!.knownCogs : null,
      hasCmp,
      costStatus,
      {
        coveragePct: costCovPct,
        missingCount: cur.missingCostLineCount,
        note:
          cur.missingCostLineCount > 0
            ? `${cur.missingCostLineCount} sold order item(s) lack historical unit cost.`
            : undefined,
      },
    ),
    grossProfit: makeMetric(
      costStatus === 'unavailable' ? null : cur.knownGrossProfit,
      prevCostValid ? prev!.knownGrossProfit : null,
      hasCmp,
      costStatus,
      {
        coveragePct: costCovPct,
        missingCount: cur.missingCostLineCount,
        note:
          cur.missingCostLineCount > 0
            ? `Known gross profit across ${costCovPct}% cost-covered items (${cur.missingCostLineCount} missing).`
            : undefined,
      },
    ),
    grossMargin: makeMetric(curMargin, prevMargin, hasCmp, costStatus, {
      coveragePct: costCovPct,
      missingCount: cur.missingCostLineCount,
    }),
    providerFees: makeMetric(
      cur.knownProviderFees,
      prev?.knownProviderFees ?? null,
      hasCmp,
      cur.missingFeeTxCount > 0 ? 'partial' : 'complete',
      {
        missingCount: cur.missingFeeTxCount,
        note:
          cur.missingFeeTxCount > 0
            ? `${cur.missingFeeTxCount} transaction(s) have no recorded gateway fee.`
            : undefined,
      },
    ),
  };

  // Time Series Buckets (with aligned comparison buckets!)
  const curBuckets = buildTimeBuckets(win, win.granularity);
  const cmpBuckets = hasCmp ? buildTimeBuckets(win.comparison, win.granularity) : [];

  const timeSeries: TimeSeriesBucketPoint[] = curBuckets.map((b, idx) => {
    const bRoll = computePeriodRollup(
      data,
      b.startMs,
      b.endMs,
      filters,
      segmentMembers,
      firstOrderTimeByCustomer,
    );
    const cmpBucket = cmpBuckets[idx];
    const cRoll = cmpBucket
      ? computePeriodRollup(
          data,
          cmpBucket.startMs,
          cmpBucket.endMs,
          filters,
          segmentMembers,
          firstOrderTimeByCustomer,
        )
      : null;
    const shipmentsInBucket = data.delivery.shipments.filter(s => {
      const st = Date.parse(s.createdAt);
      return !Number.isNaN(st) && st >= b.startMs && st <= b.endMs;
    }).length;
    return {
      key: b.key,
      label: b.label,
      startYmd: b.startYmd,
      endYmd: b.endYmd,
      grossSales: bRoll.grossMerchandiseSales,
      discounts: bRoll.merchandiseDiscounts,
      returns: bRoll.merchandiseReturns,
      netSales: bRoll.netSales,
      collectedPayments: bRoll.collectedPayments,
      refunds: bRoll.completedRefunds,
      grossProfit:
        bRoll.totalSoldLineCount > 0 && bRoll.knownCostLineCount === 0
          ? null
          : bRoll.knownGrossProfit,
      cogs: bRoll.totalSoldLineCount > 0 && bRoll.knownCostLineCount === 0 ? null : bRoll.knownCogs,
      orders: bRoll.ordersCount,
      units: bRoll.unitsSold,
      aov: bRoll.ordersCount > 0 ? Math.round(bRoll.netSales / bRoll.ordersCount) : 0,
      personalizationRevenue: bRoll.personalizationSales,
      shipments: shipmentsInBucket,
      newCustomers: bRoll.newCustomers,
      returningCustomers: bRoll.returningCustomers,
      comparisonNetSales: cRoll ? cRoll.netSales : null,
      comparisonOrders: cRoll ? cRoll.ordersCount : null,
      comparisonCollected: cRoll ? cRoll.collectedPayments : null,
    };
  });

  // Filtered recognized orders in period for dimensional breakdowns
  const prodMap = new Map(data.catalogue.products.map(p => [p.id, p]));
  const teamMap = new Map(data.catalogue.teams.map(t => [t.id, t]));
  const leagueMap = new Map(data.catalogue.leagues.map(l => [l.id, l]));
  const brandMap = new Map(data.catalogue.brands.map(b => [b.id, b]));

  const recognizedInPeriod = data.orders.orders.filter(o => {
    if (!isRecognizedOrder(o)) return false;
    const t = Date.parse(o.createdAt);
    return (
      !Number.isNaN(t) &&
      t >= win.startMs &&
      t <= win.endMs &&
      orderMatchesOrderLevelFilters(o, data, filters, segmentMembers)
    );
  });

  // Sales by Day of Week (Africa/Dar_es_Salaam)
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const byDayOfWeek = dayNames.map(d => ({ label: d, netSales: 0, orders: 0 }));
  for (const ord of recognizedInPeriod) {
    const eatDate = new Date(Date.parse(ord.createdAt) + 3 * 3600_000);
    const dow = eatDate.getUTCDay();
    byDayOfWeek[dow].netSales += ord.total;
    byDayOfWeek[dow].orders += 1;
  }

  // Sales by Order Source
  const sourceAgg = new Map<
    string,
    { source: string; orders: number; units: number; netSales: number }
  >();
  for (const ord of recognizedInPeriod) {
    const curS = sourceAgg.get(ord.source) ?? {
      source: ord.source,
      orders: 0,
      units: 0,
      netSales: 0,
    };
    curS.orders += 1;
    curS.units += ord.items.reduce((s, i) => s + i.quantity, 0);
    curS.netSales += ord.total;
    sourceAgg.set(ord.source, curS);
  }
  const byOrderSource = [...sourceAgg.values()].sort((a, b) => b.netSales - a.netSales);

  // Product, Size, Edition, Season, Brand, Category & Football Team/League Aggregations
  type ProdAgg = {
    productId: string;
    name: string;
    slug: string;
    image: string;
    teamId: string;
    teamName: string;
    category: string;
    brandId: string;
    brandName: string;
    season: string;
    edition: string;
    jerseyType: string;
    unitsSold: number;
    returnedUnits: number;
    grossSales: number;
    netSales: number;
    knownCogs: number;
    coveredRevenue: number;
    knownCostLines: number;
    totalLines: number;
    personalizationUnits: number;
    personalizationRevenue: number;
    discountCount: number;
    availableStock: number;
    sizeBreakdown: Record<string, number>;
  };

  const prodStats = new Map<string, ProdAgg>();
  for (const p of data.catalogue.products) {
    const avail = p.variants.reduce((sum, v) => {
      const row = variantInventoryRow(data.catalogue, data.inventory, p, v);
      return sum + (row.tracked && row.verified ? row.available : (v.quantity ?? 0));
    }, 0);
    prodStats.set(p.id, {
      productId: p.id,
      name: p.name,
      slug: p.slug,
      image: p.media[0]?.key ?? '',
      teamId: p.teamId,
      teamName: teamMap.get(p.teamId)?.name ?? p.teamId,
      category: p.category,
      brandId: p.brandId,
      brandName: brandMap.get(p.brandId)?.name ?? p.brandId,
      season: p.season,
      edition: p.edition,
      jerseyType: p.jerseyType,
      unitsSold: 0,
      returnedUnits: 0,
      grossSales: 0,
      netSales: 0,
      knownCogs: 0,
      coveredRevenue: 0,
      knownCostLines: 0,
      totalLines: 0,
      personalizationUnits: 0,
      personalizationRevenue: 0,
      discountCount: 0,
      availableStock: avail,
      sizeBreakdown: {},
    });
  }

  const sizeDemand = new Map<string, { size: string; units: number; netSales: number }>();
  const editionDemand = new Map<string, { edition: string; units: number; netSales: number }>();
  const seasonDemand = new Map<string, { season: string; units: number; netSales: number }>();
  const categoryDemand = new Map<string, { category: string; units: number; netSales: number }>();
  const brandDemand = new Map<
    string,
    { brandId: string; brandName: string; units: number; netSales: number }
  >();
  const jerseyTypeDemand = new Map<
    string,
    { jerseyType: string; units: number; netSales: number }
  >();
  const teamBuyers = new Map<string, Set<string>>();

  for (const ord of recognizedInPeriod) {
    const fullMerch = ord.items.reduce(
      (s, i) => s + lineEffectiveUnitPrice(i.snapshot) * i.quantity,
      0,
    );
    const buyerKey = customerIdentityKey(ord);
    for (const it of ord.items) {
      const p = prodMap.get(it.snapshot.productId);
      if (!itemMatchesFilters(it, p, data.catalogue, filters)) continue;
      const unitEff = lineEffectiveUnitPrice(it.snapshot);
      const lineGross = unitEff * it.quantity;
      const share = fullMerch > 0 ? lineGross / fullMerch : 0;
      const allocDisc = Math.round(ord.discountTotal * share);
      const retVal = unitEff * it.returnedQuantity;
      const lineNet = Math.max(0, lineGross - allocDisc - retVal);
      const printFee = (it.snapshot.personalization?.fee ?? 0) * it.quantity;

      let row = prodStats.get(it.snapshot.productId);
      if (!row) {
        row = {
          productId: it.snapshot.productId,
          name: it.snapshot.productName,
          slug: it.snapshot.slug,
          image: it.snapshot.image,
          teamId: p?.teamId ?? '',
          teamName: it.snapshot.teamName,
          category: p?.category ?? 'club',
          brandId: p?.brandId ?? '',
          brandName: p ? (brandMap.get(p.brandId)?.name ?? p.brandId) : 'Unknown',
          season: it.snapshot.season,
          edition: it.snapshot.edition,
          jerseyType: p?.jerseyType ?? 'home',
          unitsSold: 0,
          returnedUnits: 0,
          grossSales: 0,
          netSales: 0,
          knownCogs: 0,
          coveredRevenue: 0,
          knownCostLines: 0,
          totalLines: 0,
          personalizationUnits: 0,
          personalizationRevenue: 0,
          discountCount: 0,
          availableStock: 0,
          sizeBreakdown: {},
        };
        prodStats.set(it.snapshot.productId, row);
      }

      row.unitsSold += it.quantity;
      row.returnedUnits += it.returnedQuantity;
      row.grossSales += lineGross;
      row.netSales += lineNet;
      row.totalLines += 1;
      row.sizeBreakdown[it.snapshot.size] =
        (row.sizeBreakdown[it.snapshot.size] ?? 0) + it.quantity;
      if (it.snapshot.personalization) {
        row.personalizationUnits += it.quantity;
        row.personalizationRevenue += printFee;
      }
      if (ord.discountTotal > 0) row.discountCount += 1;
      if (typeof it.snapshot.unitCost === 'number') {
        row.knownCostLines += 1;
        row.knownCogs += it.snapshot.unitCost * Math.max(0, it.quantity - it.returnedQuantity);
        row.coveredRevenue += lineNet;
      }

      if (row.teamId) {
        const set = teamBuyers.get(row.teamId) ?? new Set<string>();
        set.add(buyerKey);
        teamBuyers.set(row.teamId, set);
      }

      const sz = sizeDemand.get(it.snapshot.size) ?? {
        size: it.snapshot.size,
        units: 0,
        netSales: 0,
      };
      sz.units += it.quantity;
      sz.netSales += lineNet;
      sizeDemand.set(it.snapshot.size, sz);

      const edKey = it.snapshot.edition || 'Standard';
      const ed = editionDemand.get(edKey) ?? { edition: edKey, units: 0, netSales: 0 };
      ed.units += it.quantity;
      ed.netSales += lineNet;
      editionDemand.set(edKey, ed);

      const snKey = it.snapshot.season || 'Unspecified';
      const sn = seasonDemand.get(snKey) ?? { season: snKey, units: 0, netSales: 0 };
      sn.units += it.quantity;
      sn.netSales += lineNet;
      seasonDemand.set(snKey, sn);

      const catKey = row.category || 'club';
      const cat = categoryDemand.get(catKey) ?? { category: catKey, units: 0, netSales: 0 };
      cat.units += it.quantity;
      cat.netSales += lineNet;
      categoryDemand.set(catKey, cat);

      const brKey = row.brandId || 'other';
      const br = brandDemand.get(brKey) ?? {
        brandId: brKey,
        brandName: row.brandName || brKey,
        units: 0,
        netSales: 0,
      };
      br.units += it.quantity;
      br.netSales += lineNet;
      brandDemand.set(brKey, br);

      const jtKey = row.jerseyType || 'home';
      const jt = jerseyTypeDemand.get(jtKey) ?? { jerseyType: jtKey, units: 0, netSales: 0 };
      jt.units += it.quantity;
      jt.netSales += lineNet;
      jerseyTypeDemand.set(jtKey, jt);
    }
  }

  const productRows = [...prodStats.values()].map(r => {
    const avgSellingPrice = r.unitsSold > 0 ? Math.round(r.netSales / r.unitsSold) : 0;
    const returnRate = r.unitsSold > 0 ? (r.returnedUnits / r.unitsSold) * 100 : 0;
    const grossProfit = r.knownCostLines > 0 ? r.coveredRevenue - r.knownCogs : null;
    const grossMargin =
      grossProfit !== null && r.coveredRevenue > 0 ? (grossProfit / r.coveredRevenue) * 100 : null;
    const costCoveragePct =
      r.totalLines > 0 ? Math.round((r.knownCostLines / r.totalLines) * 100) : null;
    return { ...r, avgSellingPrice, returnRate, grossProfit, grossMargin, costCoveragePct };
  });

  // Sales by Collection
  const byCollection = data.catalogue.collections
    .map(col => {
      const memberIds = new Set(collectionProducts(col, data.catalogue).map(p => p.id));
      const members = productRows.filter(r => memberIds.has(r.productId));
      return {
        collectionId: col.id,
        name: col.name,
        units: members.reduce((s, m) => s + m.unitsSold, 0),
        netSales: members.reduce((s, m) => s + m.netSales, 0),
      };
    })
    .sort((a, b) => b.netSales - a.netSales);

  // Deterministic Product Insights
  const productInsights: { id: string; title: string; detail: string; href: string }[] = [];
  for (const r of productRows) {
    if (r.unitsSold >= 2 && r.availableStock <= 4) {
      productInsights.push({
        id: `ins-low-${r.productId}`,
        title: `${r.name} has strong demand with low remaining stock`,
        detail: `${r.unitsSold} unit(s) sold in period; ${r.availableStock} unit(s) available.`,
        href: `/admin/inventory`,
      });
    }
    const topSize = Object.entries(r.sizeBreakdown).sort((a, b) => b[1] - a[1])[0];
    if (topSize && r.unitsSold >= 3 && topSize[1] / r.unitsSold >= 0.5) {
      productInsights.push({
        id: `ins-size-${r.productId}`,
        title: `Size ${topSize[0]} drives ${Math.round((topSize[1] / r.unitsSold) * 100)}% of ${r.name} sales`,
        detail: `${topSize[1]} of ${r.unitsSold} units sold were size ${topSize[0]}.`,
        href: `/admin/products/${r.productId}`,
      });
    }
    if (r.unitsSold === 0 && r.availableStock > 0) {
      productInsights.push({
        id: `ins-nosale-${r.productId}`,
        title: `${r.name} has ${r.availableStock} unit(s) in stock with zero sales in period`,
        detail: 'Consider featuring in a collection or matchday campaign.',
        href: `/admin/products/${r.productId}`,
      });
    }
  }

  // Football Demand Intelligence (Clubs, National Teams, Leagues)
  const totalMerchNet = Math.max(
    1,
    productRows.reduce((s, r) => s + r.netSales, 0),
  );
  const teamPerformance = data.catalogue.teams.map(team => {
    const rows = productRows.filter(r => r.teamId === team.id);
    const units = rows.reduce((s, r) => s + r.unitsSold, 0);
    const netSales = rows.reduce((s, r) => s + r.netSales, 0);
    const availableStock = rows.reduce((s, r) => s + r.availableStock, 0);
    const personalizationUnits = rows.reduce((s, r) => s + r.personalizationUnits, 0);
    const league = team.leagueId ? leagueMap.get(team.leagueId) : undefined;
    const sizeTotals: Record<string, number> = {};
    for (const r of rows) {
      for (const [sz, qty] of Object.entries(r.sizeBreakdown)) {
        sizeTotals[sz] = (sizeTotals[sz] ?? 0) + qty;
      }
    }
    return {
      teamId: team.id,
      name: team.name,
      type: team.type,
      country: team.country,
      image: team.image?.key ?? '',
      leagueId: team.leagueId,
      leagueName: league?.name ?? (team.type === 'national' ? 'International' : 'Unassigned'),
      unitsSold: units,
      netSales,
      customersCount: teamBuyers.get(team.id)?.size ?? 0,
      availableStock,
      revenueSharePct: productRows.some(r => r.netSales > 0) ? (netSales / totalMerchNet) * 100 : 0,
      personalizationUnits,
      topProducts: rows.sort((a, b) => b.netSales - a.netSales).slice(0, 5),
      sizeTotals,
    };
  });

  const clubPerformance = teamPerformance
    .filter(t => t.type === 'club')
    .sort((a, b) => b.netSales - a.netSales || b.unitsSold - a.unitsSold);
  const nationalPerformance = teamPerformance
    .filter(t => t.type === 'national')
    .sort((a, b) => b.netSales - a.netSales || b.unitsSold - a.unitsSold);

  const leaguePerformance = data.catalogue.leagues
    .map(lg => {
      const clubs = clubPerformance.filter(c => c.leagueId === lg.id);
      return {
        leagueId: lg.id,
        name: lg.name,
        country: lg.country,
        unitsSold: clubs.reduce((s, c) => s + c.unitsSold, 0),
        netSales: clubs.reduce((s, c) => s + c.netSales, 0),
        clubsCount: clubs.length,
      };
    })
    .sort((a, b) => b.netSales - a.netSales);

  // Inventory Analytics (Valuation, Sell-Through, Turnover, Slow-Moving, Aging)
  const slowDays = options?.slowMovingDays ?? 30;
  const slowStartMs = nowMs - slowDays * 86_400_000;
  const newReceiptGraceMs = nowMs - 14 * 86_400_000;

  let totalPhysicalUnits = 0;
  let totalAvailableUnits = 0;
  let totalReservedUnits = 0;
  let totalUnavailableUnits = 0;
  let knownInventoryCostValue = 0;
  let costCoveredVariantCount = 0;
  let missingCostVariantCount = 0;
  let lowStockVariants = 0;
  let outOfStockVariants = 0;
  let verifiedVariantCount = 0;
  let totalTrackedVariantCount = 0;

  const invByLocation = new Map<
    string,
    { locationId: string; name: string; onHand: number; available: number; knownCostValue: number }
  >();
  for (const loc of data.inventory.locations) {
    invByLocation.set(loc.id, {
      locationId: loc.id,
      name: loc.name,
      onHand: 0,
      available: 0,
      knownCostValue: 0,
    });
  }

  // Latest receipt timestamp per variant from recorded movements (never invented!)
  const earliestReceiptMs = new Map<string, number>();
  for (const mov of data.inventory.movements) {
    if (mov.type === 'received') {
      const mt = Date.parse(mov.date);
      if (!Number.isNaN(mt)) {
        const prevT = earliestReceiptMs.get(mov.variantId);
        if (prevT === undefined || mt < prevT) earliestReceiptMs.set(mov.variantId, mt);
      }
    }
  }

  // Units sold per variant in slow-moving window
  const recentVariantSales = new Map<string, number>();
  for (const ord of data.orders.orders) {
    if (!isRecognizedOrder(ord)) continue;
    const ot = Date.parse(ord.createdAt);
    if (!Number.isNaN(ot) && ot >= slowStartMs) {
      for (const it of ord.items) {
        recentVariantSales.set(
          it.snapshot.variantId,
          (recentVariantSales.get(it.snapshot.variantId) ?? 0) + it.quantity,
        );
      }
    }
  }

  const slowMovingVariants: {
    variantId: string;
    productName: string;
    size: string;
    sku: string;
    available: number;
    unitsSoldInWindow: number;
  }[] = [];
  const agingBuckets = {
    '0-30d': 0,
    '31-60d': 0,
    '61-90d': 0,
    '90d+': 0,
    unrecorded: 0,
  };
  const invBySize = new Map<string, number>();
  const invByCategory = new Map<string, number>();

  for (const p of data.catalogue.products) {
    for (const v of p.variants) {
      const row = variantInventoryRow(
        data.catalogue,
        data.inventory,
        p,
        v,
        filters.locationId || undefined,
      );
      if (row.tracked) totalTrackedVariantCount += 1;
      if (row.tracked && row.verified) {
        verifiedVariantCount += 1;
        totalPhysicalUnits += row.onHand;
        totalAvailableUnits += row.available;
        totalReservedUnits += row.reserved;
        totalUnavailableUnits += row.unavailable;
        if (row.status === 'low-stock') lowStockVariants += 1;
        if (row.status === 'out-of-stock') outOfStockVariants += 1;

        invBySize.set(v.size, (invBySize.get(v.size) ?? 0) + row.available);
        invByCategory.set(p.category, (invByCategory.get(p.category) ?? 0) + row.available);

        if (p.cost !== null) {
          costCoveredVariantCount += 1;
          knownInventoryCostValue += row.onHand * p.cost;
        } else if (row.onHand > 0) {
          missingCostVariantCount += 1;
        }

        // Aging by recorded receipt date
        if (row.onHand > 0) {
          const recMs = earliestReceiptMs.get(v.id);
          if (recMs === undefined) {
            agingBuckets.unrecorded += row.onHand;
          } else {
            const ageDays = Math.floor((nowMs - recMs) / 86_400_000);
            if (ageDays <= 30) agingBuckets['0-30d'] += row.onHand;
            else if (ageDays <= 60) agingBuckets['31-60d'] += row.onHand;
            else if (ageDays <= 90) agingBuckets['61-90d'] += row.onHand;
            else agingBuckets['90d+'] += row.onHand;
          }
        }

        // Slow-moving check (excludes newly received stock within last 14 days!)
        const recMs = earliestReceiptMs.get(v.id);
        const isNewlyReceived = recMs !== undefined && recMs >= newReceiptGraceMs;
        const soldRecent = recentVariantSales.get(v.id) ?? 0;
        if (row.available > 0 && !isNewlyReceived && soldRecent === 0) {
          slowMovingVariants.push({
            variantId: v.id,
            productName: p.name,
            size: v.size,
            sku: v.sku,
            available: row.available,
            unitsSoldInWindow: soldRecent,
          });
        }
      }
    }
  }

  for (const bal of data.inventory.balances) {
    const locEntry = invByLocation.get(bal.locationId);
    if (!locEntry) continue;
    let prodCost: number | null = null;
    for (const p of data.catalogue.products) {
      if (p.variants.some(v => v.id === bal.variantId)) {
        prodCost = p.cost;
        break;
      }
    }
    locEntry.onHand += bal.onHand;
    locEntry.available += Math.max(0, bal.onHand - bal.reserved - bal.unavailable);
    if (prodCost !== null) locEntry.knownCostValue += bal.onHand * prodCost;
  }

  const sellThroughPct =
    verifiedVariantCount > 0 && cur.unitsSold + totalAvailableUnits > 0
      ? (cur.unitsSold / (cur.unitsSold + totalAvailableUnits)) * 100
      : null;
  const inventoryTurnover =
    verifiedVariantCount > 0 &&
    cur.knownCostLineCount > 0 &&
    knownInventoryCostValue > 0 &&
    missingCostVariantCount === 0
      ? cur.knownCogs / knownInventoryCostValue
      : null;

  let movementsReceivedInPeriod = 0;
  let movementsFulfilledInPeriod = 0;
  for (const m of data.inventory.movements) {
    const mt = Date.parse(m.date);
    if (Number.isNaN(mt) || mt < win.startMs || mt > win.endMs) continue;
    if (m.type === 'received') movementsReceivedInPeriod += Math.max(0, m.delta);
    if (m.type === 'order-fulfilled') movementsFulfilledInPeriod += Math.abs(m.delta);
  }

  // Customer Analytics & Retention Cohorts
  const customerLifetimeMap = new Map<
    string,
    {
      key: string;
      name: string;
      customerId?: string;
      orders: number;
      netSpend: number;
      firstOrderAt: string;
      lastOrderAt: string;
      source: string;
    }
  >();

  for (const ord of data.orders.orders) {
    if (!isRecognizedOrder(ord)) continue;
    const key = customerIdentityKey(ord);
    const existing = customerLifetimeMap.get(key);
    const ordNet = Math.max(0, ord.total - ord.amountRefunded);
    if (!existing) {
      customerLifetimeMap.set(key, {
        key,
        name: `${ord.customer.firstName} ${ord.customer.lastName}`.trim(),
        customerId: ord.customer.accountId,
        orders: 1,
        netSpend: ordNet,
        firstOrderAt: ord.createdAt,
        lastOrderAt: ord.createdAt,
        source: ord.source,
      });
    } else {
      existing.orders += 1;
      existing.netSpend += ordNet;
      if (ord.createdAt < existing.firstOrderAt) {
        existing.firstOrderAt = ord.createdAt;
        existing.source = ord.source;
      }
      if (ord.createdAt > existing.lastOrderAt) existing.lastOrderAt = ord.createdAt;
    }
  }

  const allBuyers = [...customerLifetimeMap.values()].sort((a, b) => b.netSpend - a.netSpend);
  const repeatBuyersAllTime = allBuyers.filter(b => b.orders >= 2).length;
  const repeatPurchaseRateAllTime =
    allBuyers.length > 0 ? (repeatBuyersAllTime / allBuyers.length) * 100 : 0;
  const avgCustomerSpend =
    allBuyers.length > 0
      ? Math.round(allBuyers.reduce((s, b) => s + b.netSpend, 0) / allBuyers.length)
      : 0;
  const avgOrdersPerCustomer =
    allBuyers.length > 0 ? allBuyers.reduce((s, b) => s + b.orders, 0) / allBuyers.length : 0;

  // Monthly Retention Cohorts (M0, M+1, M+2, M+3)
  const cohortBuckets = new Map<
    string,
    { cohortMonth: string; size: number; activeByOffset: [number, number, number, number] }
  >();
  const customerOrderMonths = new Map<string, Set<string>>();
  for (const ord of data.orders.orders) {
    if (!isRecognizedOrder(ord)) continue;
    const key = customerIdentityKey(ord);
    const ym = new Date(Date.parse(ord.createdAt) + 3 * 3600_000).toISOString().slice(0, 7);
    const set = customerOrderMonths.get(key) ?? new Set<string>();
    set.add(ym);
    customerOrderMonths.set(key, set);
  }
  for (const buyer of allBuyers) {
    const firstYm = new Date(Date.parse(buyer.firstOrderAt) + 3 * 3600_000)
      .toISOString()
      .slice(0, 7);
    const entry = cohortBuckets.get(firstYm) ?? {
      cohortMonth: firstYm,
      size: 0,
      activeByOffset: [0, 0, 0, 0],
    };
    entry.size += 1;
    const months = customerOrderMonths.get(buyer.key) ?? new Set<string>();
    const [fy, fm] = firstYm.split('-').map(Number);
    for (let offset = 0; offset <= 3; offset++) {
      let ty = fy;
      let tm = fm + offset;
      while (tm > 12) {
        tm -= 12;
        ty += 1;
      }
      const targetYm = `${ty}-${String(tm).padStart(2, '0')}`;
      if (months.has(targetYm)) entry.activeByOffset[offset] += 1;
    }
    cohortBuckets.set(firstYm, entry);
  }
  const retentionCohorts = [...cohortBuckets.values()]
    .sort((a, b) => a.cohortMonth.localeCompare(b.cohortMonth))
    .slice(-6);

  // Geographic Analytics (Tanzania Regions & Districts)
  const regionMap = new Map<
    string,
    {
      region: string;
      orders: number;
      deliveredOrders: number;
      units: number;
      netSales: number;
      deliveryFees: number;
    }
  >();
  const districtMap = new Map<
    string,
    { region: string; district: string; orders: number; units: number; netSales: number }
  >();
  for (const ord of recognizedInPeriod) {
    const reg = ord.address.region || 'Unspecified';
    const rRow = regionMap.get(reg) ?? {
      region: reg,
      orders: 0,
      deliveredOrders: 0,
      units: 0,
      netSales: 0,
      deliveryFees: 0,
    };
    const qty = ord.items.reduce((s, i) => s + i.quantity, 0);
    rRow.orders += 1;
    if (ord.fulfillmentStatus === 'delivered') rRow.deliveredOrders += 1;
    rRow.units += qty;
    rRow.netSales += ord.total;
    rRow.deliveryFees += ord.deliveryFee;
    regionMap.set(reg, rRow);

    if (ord.address.district) {
      const dKey = `${reg}::${ord.address.district}`;
      const dRow = districtMap.get(dKey) ?? {
        region: reg,
        district: ord.address.district,
        orders: 0,
        units: 0,
        netSales: 0,
      };
      dRow.orders += 1;
      dRow.units += qty;
      dRow.netSales += ord.total;
      districtMap.set(dKey, dRow);
    }
  }
  const byRegion = [...regionMap.values()]
    .map(r => ({
      ...r,
      aov: r.orders > 0 ? Math.round(r.netSales / r.orders) : 0,
      completionRate: r.orders > 0 ? (r.deliveredOrders / r.orders) * 100 : 0,
    }))
    .sort((a, b) => b.netSales - a.netSales);
  const byDistrict = [...districtMap.values()].sort((a, b) => b.netSales - a.netSales);

  // Personalization Analytics (Strictly excludes custom personal names!)
  let eligibleJerseysSold = 0;
  let personalizedJerseysSold = 0;
  for (const ord of recognizedInPeriod) {
    for (const it of ord.items) {
      const p = prodMap.get(it.snapshot.productId);
      if (p?.personalization.enabled || it.snapshot.personalization)
        eligibleJerseysSold += it.quantity;
      if (it.snapshot.personalization) personalizedJerseysSold += it.quantity;
    }
  }
  const jobsInPeriod = data.orders.jobs.filter(j => {
    const jt = Date.parse(j.createdAt);
    return !Number.isNaN(jt) && jt >= win.startMs && jt <= win.endMs;
  });
  const completedJobs = jobsInPeriod.filter(j => j.status === 'completed');
  const pendingJobs = data.orders.jobs.filter(j =>
    ['pending', 'in-progress', 'quality-check', 'rework-required'].includes(j.status),
  );
  const reworkedJobs = jobsInPeriod.filter(
    j => !!j.reworkReason.trim() || j.status === 'rework-required',
  );
  const prodDurationsHrs = completedJobs
    .filter(j => j.startedAt && j.completedAt)
    .map(j => Math.max(0, (Date.parse(j.completedAt!) - Date.parse(j.startedAt!)) / 3600_000));
  const avgProductionHours =
    prodDurationsHrs.length > 0
      ? prodDurationsHrs.reduce((s, h) => s + h, 0) / prodDurationsHrs.length
      : null;

  const numberCounts = new Map<string, number>();
  for (const ord of recognizedInPeriod) {
    for (const it of ord.items) {
      const num = it.snapshot.personalization?.number?.trim();
      if (num) {
        numberCounts.set(num, (numberCounts.get(num) ?? 0) + it.quantity);
      }
    }
  }
  const popularNumbers = [...numberCounts.entries()]
    .map(([jerseyNumber, count]) => ({ jerseyNumber: `#${jerseyNumber}`, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // Marketing Analytics
  const campaignRows = data.marketing.campaigns
    .filter(c => c.status !== 'archived')
    .map(c => {
      const attrOrders = recognizedInPeriod.filter(
        o => !!c.discountId && o.appliedDiscounts?.some(d => d.discountId === c.discountId),
      );
      return {
        id: c.id,
        name: c.name,
        type: c.type,
        discountId: c.discountId,
        status: effectiveCampaignStatus(c, nowIso),
        startAt: c.startAt,
        endAt: c.endAt,
        attributedOrders: attrOrders.length,
        attributedNetSales: attrOrders.reduce((s, o) => s + o.total, 0),
        discountValue: attrOrders.reduce((s, o) => s + o.discountTotal, 0),
        allTimeAttributedOrders: countCampaignAttributedOrders(c, data.orders.orders),
      };
    });

  const discountRows = data.discounts.discounts
    .filter(d => d.status !== 'archived')
    .map(d => {
      const redemptions = data.discounts.redemptions.filter(r => {
        if (r.discountId !== d.id || r.status !== 'active') return false;
        const rt = Date.parse(r.createdAt);
        return !Number.isNaN(rt) && rt >= win.startMs && rt <= win.endMs;
      });
      const matchedOrders = recognizedInPeriod.filter(o =>
        o.appliedDiscounts?.some(ad => ad.discountId === d.id),
      );
      const netSales = matchedOrders.reduce((s, o) => s + o.total, 0);
      return {
        id: d.id,
        name: d.name,
        code: d.code || '(Automatic)',
        type: d.type,
        redemptions: redemptions.length,
        discountValue: redemptions.reduce((s, r) => s + r.totalDiscount, 0),
        netSales,
        aov: matchedOrders.length > 0 ? Math.round(netSales / matchedOrders.length) : 0,
      };
    });

  const flashSaleRows = data.marketing.flashSales.map(fs => {
    const fsStart = Date.parse(fs.startAt);
    const fsEnd = Date.parse(fs.endAt);
    const windowOrders = data.orders.orders.filter(o => {
      if (!isRecognizedOrder(o)) return false;
      const t = Date.parse(o.createdAt);
      return t >= fsStart && t <= fsEnd;
    });
    let eligibleUnits = 0;
    let windowSales = 0;
    let attributedDiscountVal = 0;
    for (const o of windowOrders) {
      const matchedItems = o.items.filter(i => fs.productIds.includes(i.snapshot.productId));
      if (matchedItems.length > 0) {
        eligibleUnits += matchedItems.reduce((s, i) => s + i.quantity, 0);
        windowSales += matchedItems.reduce(
          (s, i) => s + lineEffectiveUnitPrice(i.snapshot) * i.quantity,
          0,
        );
      }
      if (fs.discountId) {
        attributedDiscountVal += (o.appliedDiscounts ?? [])
          .filter(d => d.discountId === fs.discountId)
          .reduce((s, d) => s + d.merchandiseDiscount, 0);
      }
    }
    return {
      id: fs.id,
      name: fs.name,
      eligibleProductsCount: fs.productIds.length,
      unitsSoldDuringWindow: eligibleUnits,
      windowSales,
      attributedDiscountVal,
      startAt: fs.startAt,
      endAt: fs.endAt,
    };
  });

  // Payment Analytics
  const txsInPeriod = data.payments.transactions.filter(t => {
    const tt = Date.parse(t.createdAt);
    return (
      !Number.isNaN(tt) &&
      tt >= win.startMs &&
      tt <= win.endMs &&
      (!filters.paymentMethod || t.method === filters.paymentMethod)
    );
  });
  const paymentByMethodMap = new Map<
    string,
    {
      method: string;
      attempts: number;
      successful: number;
      failed: number;
      pending: number;
      collectedAmount: number;
      refundAmount: number;
      knownFees: number;
    }
  >();
  for (const tx of txsInPeriod) {
    const m = paymentByMethodMap.get(tx.method) ?? {
      method: tx.method,
      attempts: 0,
      successful: 0,
      failed: 0,
      pending: 0,
      collectedAmount: 0,
      refundAmount: 0,
      knownFees: 0,
    };
    m.attempts += 1;
    if (tx.status === 'successful') {
      m.successful += 1;
      m.collectedAmount += tx.amount;
      if (typeof tx.providerFee === 'number') m.knownFees += tx.providerFee;
    } else if (tx.status === 'failed' || tx.status === 'expired') {
      m.failed += 1;
    } else {
      m.pending += 1;
    }
    paymentByMethodMap.set(tx.method, m);
  }
  for (const rfd of data.payments.refunds) {
    if (rfd.status !== 'completed') continue;
    const rt = Date.parse(rfd.completedAt ?? rfd.updatedAt);
    if (Number.isNaN(rt) || rt < win.startMs || rt > win.endMs) continue;
    const m = paymentByMethodMap.get(rfd.method) ?? {
      method: rfd.method,
      attempts: 0,
      successful: 0,
      failed: 0,
      pending: 0,
      collectedAmount: 0,
      refundAmount: 0,
      knownFees: 0,
    };
    m.refundAmount += rfd.amount;
    paymentByMethodMap.set(rfd.method, m);
  }
  const paymentMethodsTable = [...paymentByMethodMap.values()]
    .map(m => ({
      ...m,
      attemptSuccessRate: m.attempts > 0 ? (m.successful / m.attempts) * 100 : 0,
    }))
    .sort((a, b) => b.collectedAmount - a.collectedAmount);

  const attemptSuccessRate =
    txsInPeriod.length > 0
      ? (txsInPeriod.filter(t => t.status === 'successful').length / txsInPeriod.length) * 100
      : null;

  // Delivery Analytics
  const shipmentsInPeriod = data.delivery.shipments.filter(s => {
    const st = Date.parse(s.createdAt);
    return !Number.isNaN(st) && st >= win.startMs && st <= win.endMs;
  });
  const deliveredShipments = shipmentsInPeriod.filter(s => s.status === 'delivered');
  const activeShipments = shipmentsInPeriod.filter(s =>
    ['pending', 'ready-to-dispatch', 'dispatched', 'in-transit', 'out-for-delivery'].includes(
      s.status,
    ),
  );
  const exceptionShipments = shipmentsInPeriod.filter(s =>
    ['delivery-attempted', 'failed', 'returned-to-sender'].includes(s.status),
  );

  const transitHoursList = deliveredShipments
    .filter(s => s.dispatchedAt && s.deliveredAt)
    .map(s => Math.max(0, (Date.parse(s.deliveredAt!) - Date.parse(s.dispatchedAt!)) / 3600_000));
  const avgTransitHours =
    transitHoursList.length > 0
      ? transitHoursList.reduce((s, h) => s + h, 0) / transitHoursList.length
      : null;

  const prepHoursList = shipmentsInPeriod
    .filter(s => s.dispatchedAt)
    .flatMap(s => {
      const ord = data.orders.orders.find(o => o.id === s.orderId);
      if (!ord) return [];
      return [Math.max(0, (Date.parse(s.dispatchedAt!) - Date.parse(ord.createdAt)) / 3600_000)];
    });
  const avgPrepHours =
    prepHoursList.length > 0
      ? prepHoursList.reduce((s, h) => s + h, 0) / prepHoursList.length
      : null;

  // On-time delivery: ONLY evaluated when estimatedDelivery is an explicit ISO/YYYY-MM-DD promised date!
  const promisedDelivered = deliveredShipments.filter(
    s => /^\d{4}-\d{2}-\d{2}/.test(s.estimatedDelivery.trim()) && !!s.deliveredAt,
  );
  const onTimeCount = promisedDelivered.filter(
    s => s.deliveredAt!.slice(0, 10) <= s.estimatedDelivery.trim().slice(0, 10),
  ).length;
  const onTimeRate =
    promisedDelivered.length > 0 ? (onTimeCount / promisedDelivered.length) * 100 : null;

  const providerPerf = data.delivery.providers.map(prov => {
    const mine = shipmentsInPeriod.filter(s => s.providerId === prov.id);
    const deliv = mine.filter(s => s.status === 'delivered');
    const failed = mine.filter(s => s.status === 'failed' || s.status === 'returned-to-sender');
    const hrs = deliv
      .filter(s => s.dispatchedAt && s.deliveredAt)
      .map(s => Math.max(0, (Date.parse(s.deliveredAt!) - Date.parse(s.dispatchedAt!)) / 3600_000));
    return {
      providerId: prov.id,
      name: prov.name,
      type: prov.type,
      shipments: mine.length,
      delivered: deliv.length,
      failed: failed.length,
      completionRate: mine.length > 0 ? (deliv.length / mine.length) * 100 : 0,
      avgTransitHours: hrs.length > 0 ? hrs.reduce((s, h) => s + h, 0) / hrs.length : null,
      recordedDeliveryFees: mine.reduce((s, sh) => s + sh.deliveryFee, 0),
    };
  });

  return {
    generatedAt: nowIso,
    window: win,
    filters,
    kpis,
    timeSeries,
    byDayOfWeek,
    byOrderSource,
    byCollection,
    products: {
      rows: productRows,
      bySize: [...sizeDemand.values()].sort((a, b) => b.units - a.units),
      byEdition: [...editionDemand.values()].sort((a, b) => b.netSales - a.netSales),
      bySeason: [...seasonDemand.values()].sort((a, b) => b.netSales - a.netSales),
      byCategory: [...categoryDemand.values()].sort((a, b) => b.netSales - a.netSales),
      byBrand: [...brandDemand.values()].sort((a, b) => b.netSales - a.netSales),
      byJerseyType: [...jerseyTypeDemand.values()].sort((a, b) => b.netSales - a.netSales),
      withoutSalesCount: productRows.filter(r => r.unitsSold === 0).length,
      insights: productInsights,
    },
    football: {
      clubs: clubPerformance,
      nationalTeams: nationalPerformance,
      leagues: leaguePerformance,
    },
    inventory: {
      hasVerifiedInventory: verifiedVariantCount > 0,
      verifiedVariantCount,
      totalTrackedVariantCount,
      totalPhysicalUnits,
      totalAvailableUnits,
      totalReservedUnits,
      totalUnavailableUnits,
      knownInventoryCostValue,
      costCoveredVariantCount,
      missingCostVariantCount,
      lowStockVariants,
      outOfStockVariants,
      sellThroughPct,
      inventoryTurnover,
      movementsReceivedInPeriod,
      movementsFulfilledInPeriod,
      slowMovingDays: slowDays,
      slowMovingVariants,
      agingBuckets,
      byLocation: [...invByLocation.values()],
      bySize: [...invBySize.entries()].map(([size, available]) => ({ size, available })),
      byCategory: [...invByCategory.entries()].map(([category, available]) => ({
        category,
        available,
      })),
    },
    customers: {
      totalProfiles: data.customers.customers.length,
      purchasingInPeriod: cur.purchasingCustomers,
      newInPeriod: cur.newCustomers,
      returningInPeriod: cur.returningCustomers,
      repeatPurchaseRateAllTime,
      avgCustomerSpend,
      avgOrdersPerCustomer,
      topCustomers: allBuyers.slice(0, 50),
      cohorts: retentionCohorts,
      segments: data.customers.segments.map(seg => {
        const matched = evaluateSegment(
          seg,
          data.customers,
          data.orders.orders,
          data.orders.returns,
          data.catalogue,
          nowMs,
        );
        return { id: seg.id, name: seg.name, memberCount: matched.length };
      }),
    },
    geography: {
      regionsCount: byRegion.length,
      topRegion: byRegion[0]?.region ?? null,
      deliveredOrders: byRegion.reduce((s, r) => s + r.deliveredOrders, 0),
      avgDeliveryCharge:
        cur.ordersCount > 0 ? Math.round(cur.deliveryRevenue / cur.ordersCount) : 0,
      byRegion,
      byDistrict,
    },
    personalization: {
      personalizedUnitsSold: personalizedJerseysSold,
      eligibleUnitsSold: eligibleJerseysSold,
      attachRatePct:
        eligibleJerseysSold > 0 ? (personalizedJerseysSold / eligibleJerseysSold) * 100 : 0,
      revenue: cur.personalizationSales,
      completedJobsCount: completedJobs.length,
      pendingJobsCount: pendingJobs.length,
      avgProductionHours,
      reworkRatePct:
        jobsInPeriod.length > 0 ? (reworkedJobs.length / jobsInPeriod.length) * 100 : 0,
      qcPassRatePct:
        completedJobs.length > 0
          ? (completedJobs.filter(j => !j.reworkReason.trim()).length / completedJobs.length) * 100
          : null,
      popularNumbers,
    },
    marketing: {
      campaigns: campaignRows,
      discounts: discountRows,
      flashSales: flashSaleRows,
      activeSubscribers: data.marketing.subscribers.filter(s => s.status === 'subscribed').length,
      newSubscribersInPeriod: data.marketing.subscribers.filter(s => {
        if (s.status !== 'subscribed') return false;
        const ct = Date.parse(s.consentedAt);
        return !Number.isNaN(ct) && ct >= win.startMs && ct <= win.endMs;
      }).length,
    },
    payments: {
      totalAttempts: txsInPeriod.length,
      successfulCount: txsInPeriod.filter(t => t.status === 'successful').length,
      pendingCount: txsInPeriod.filter(t =>
        ['created', 'pending', 'requires-action', 'under-review'].includes(t.status),
      ).length,
      failedCount: txsInPeriod.filter(t => t.status === 'failed' || t.status === 'expired').length,
      attemptSuccessRate,
      unreconciledCount: data.payments.transactions.filter(
        t => t.reconciliationStatus === 'unreconciled',
      ).length,
      discrepancyCount: data.payments.transactions.filter(
        t => t.reconciliationStatus === 'discrepancy',
      ).length,
      duplicateCount: data.payments.transactions.filter(
        t => t.duplicateFlag || t.reconciliationStatus === 'duplicate',
      ).length,
      methodsTable: paymentMethodsTable,
    },
    delivery: {
      totalShipments: shipmentsInPeriod.length,
      deliveredCount: deliveredShipments.length,
      activeCount: activeShipments.length,
      exceptionCount: exceptionShipments.length,
      completionRate:
        shipmentsInPeriod.length > 0
          ? (deliveredShipments.length / shipmentsInPeriod.length) * 100
          : 0,
      avgPrepHours,
      avgTransitHours,
      onTimeRate,
      promisedSampleSize: promisedDelivered.length,
      providers: providerPerf,
    },
    dataQuality: computeDataQualityReport(data),
  };
}

export type FullAnalyticsReport = ReturnType<typeof buildFullAnalyticsReport>;
