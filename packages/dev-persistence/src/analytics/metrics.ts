export const ANALYTICS_TIMEZONE = 'Africa/Dar_es_Salaam';
export const EAT_OFFSET_MS = 3 * 3600_000;

export const dateRangePresets = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['7d', 'Last 7 days'],
  ['30d', 'Last 30 days'],
  ['90d', 'Last 90 days'],
  ['this-month', 'This month'],
  ['last-month', 'Last month'],
  ['this-quarter', 'This quarter'],
  ['this-year', 'This year'],
  ['365d', 'Last 365 days'],
  ['custom', 'Custom range'],
] as const;
export type DateRangePreset = (typeof dateRangePresets)[number][0];

export const comparisonModes = [
  ['previous-period', 'Previous equivalent period'],
  ['previous-month', 'Previous month'],
  ['previous-year', 'Previous year'],
  ['custom', 'Custom comparison'],
  ['none', 'No comparison'],
] as const;
export type ComparisonMode = (typeof comparisonModes)[number][0];

export const timeGranularities = [
  ['auto', 'Auto'],
  ['hour', 'Hourly'],
  ['day', 'Daily'],
  ['week', 'Weekly'],
  ['month', 'Monthly'],
  ['quarter', 'Quarterly'],
  ['year', 'Yearly'],
] as const;
export type TimeGranularity = (typeof timeGranularities)[number][0];
export type ConcreteGranularity = Exclude<TimeGranularity, 'auto'>;

export type MetricFormat = 'currency' | 'number' | 'percent' | 'hours' | 'ratio';

export type DateAttributionBasis =
  | 'order_created'
  | 'payment_confirmed'
  | 'return_updated'
  | 'refund_completed'
  | 'shipment_dispatched'
  | 'shipment_delivered'
  | 'inventory_snapshot';

export type MetricDefinition = {
  id: string;
  name: string;
  description: string;
  formula: string;
  dataSource: string;
  requiredFields: readonly string[];
  dateAttribution: DateAttributionBasis;
  supportedDimensions: readonly string[];
  format: MetricFormat;
  completenessRequirement: string;
};

export const METRIC_REGISTRY: Readonly<Record<string, MetricDefinition>> = {
  gross_sales: {
    id: 'gross_sales',
    name: 'Gross merchandise sales',
    description:
      'Total historical jersey unit price × quantity across recognized (paid, non-cancelled) orders before discounts and returns.',
    formula: 'SUM(snapshot.effectiveUnitPrice × item.quantity) for recognized orders',
    dataSource: 'Orders (historical line snapshots)',
    requiredFields: ['items[].snapshot.unitPrice', 'items[].quantity', 'paymentStatus'],
    dateAttribution: 'order_created',
    supportedDimensions: [
      'date',
      'product',
      'category',
      'collection',
      'team',
      'league',
      'brand',
      'size',
      'season',
      'source',
      'region',
    ],
    format: 'currency',
    completenessRequirement: 'Complete for all recorded orders using immutable item snapshots.',
  },
  merchandise_discounts: {
    id: 'merchandise_discounts',
    name: 'Merchandise discounts',
    description:
      'Total merchandise and order-level promotional discounts applied to recognized orders.',
    formula: 'SUM(order.discountTotal) for recognized orders',
    dataSource: 'Orders & Discount snapshots',
    requiredFields: ['discountTotal', 'appliedDiscounts'],
    dateAttribution: 'order_created',
    supportedDimensions: ['date', 'discount', 'campaign', 'source'],
    format: 'currency',
    completenessRequirement: 'Complete for all orders.',
  },
  merchandise_returns: {
    id: 'merchandise_returns',
    name: 'Merchandise returns',
    description: 'Historical merchandise value of inspected/completed returned items.',
    formula:
      'SUM(returnedItem.quantity × historicalEffectiveUnitPrice) on received/inspected/completed returns',
    dataSource: 'Order returns & historical item snapshots',
    requiredFields: ['returns[].status', 'returns[].items'],
    dateAttribution: 'return_updated',
    supportedDimensions: ['date', 'product', 'team', 'size', 'reason'],
    format: 'currency',
    completenessRequirement: 'Complete for recorded return requests.',
  },
  net_merchandise_sales: {
    id: 'net_merchandise_sales',
    name: 'Net merchandise sales',
    description:
      'Gross merchandise sales minus merchandise discounts and completed merchandise returns.',
    formula: 'Gross merchandise sales − Merchandise discounts − Merchandise returns',
    dataSource: 'Orders & Returns',
    requiredFields: ['merchandiseSubtotal', 'discountTotal', 'returns'],
    dateAttribution: 'order_created',
    supportedDimensions: ['date', 'product', 'team', 'league', 'brand', 'category', 'region'],
    format: 'currency',
    completenessRequirement: 'Complete for all recognized orders.',
  },
  personalization_sales: {
    id: 'personalization_sales',
    name: 'Personalization sales',
    description: 'Total custom and player jersey printing fees on recognized orders.',
    formula: 'SUM(order.personalizationTotal) for recognized orders',
    dataSource: 'Orders (personalization snapshots)',
    requiredFields: ['personalizationTotal'],
    dateAttribution: 'order_created',
    supportedDimensions: ['date', 'product', 'team'],
    format: 'currency',
    completenessRequirement: 'Complete for all orders.',
  },
  delivery_revenue: {
    id: 'delivery_revenue',
    name: 'Delivery revenue',
    description:
      'Customer-paid delivery fees (net of free-delivery promotions) on recognized orders.',
    formula: 'SUM(order.deliveryFee) for recognized orders',
    dataSource: 'Orders',
    requiredFields: ['deliveryFee'],
    dateAttribution: 'order_created',
    supportedDimensions: ['date', 'region', 'district', 'deliveryMethod'],
    format: 'currency',
    completenessRequirement: 'Complete for all orders.',
  },
  net_sales: {
    id: 'net_sales',
    name: 'Total net sales',
    description:
      'Recognized order revenue: net merchandise sales plus personalization sales and delivery revenue.',
    formula: 'Net merchandise sales + Personalization sales + Delivery revenue',
    dataSource: 'Orders & Returns',
    requiredFields: ['merchandiseSubtotal', 'personalizationTotal', 'deliveryFee', 'discountTotal'],
    dateAttribution: 'order_created',
    supportedDimensions: ['date', 'source', 'region', 'segment'],
    format: 'currency',
    completenessRequirement: 'Complete for all recognized orders.',
  },
  collected_payments: {
    id: 'collected_payments',
    name: 'Collected payments',
    description:
      'Confirmed payment funds actually received during the period (excludes pending, failed or expired attempts).',
    formula:
      'SUM(transaction.amount) where status = successful, attributed by confirmation timestamp',
    dataSource: 'Payment transactions & manual order payment records',
    requiredFields: ['status', 'amount', 'confirmedAt'],
    dateAttribution: 'payment_confirmed',
    supportedDimensions: ['date', 'paymentMethod', 'provider'],
    format: 'currency',
    completenessRequirement: 'Complete for recorded transactions.',
  },
  completed_refunds: {
    id: 'completed_refunds',
    name: 'Completed refunds',
    description:
      'Funds returned to customers on completed refund records (excludes requested/approved but unpaid refunds).',
    formula: 'SUM(refund.amount) where status = completed, attributed by completedAt timestamp',
    dataSource: 'Refund records',
    requiredFields: ['status', 'amount', 'completedAt'],
    dateAttribution: 'refund_completed',
    supportedDimensions: ['date', 'paymentMethod', 'reason'],
    format: 'currency',
    completenessRequirement: 'Complete for recorded refunds.',
  },
  net_collected_payments: {
    id: 'net_collected_payments',
    name: 'Net collected payments',
    description: 'Confirmed collected payments minus completed refunds in the selected period.',
    formula: 'Collected payments − Completed refunds',
    dataSource: 'Payments & Refunds',
    requiredFields: ['transactions', 'refunds'],
    dateAttribution: 'payment_confirmed',
    supportedDimensions: ['date', 'paymentMethod'],
    format: 'currency',
    completenessRequirement: 'Complete for recorded transactions and refunds.',
  },
  cogs: {
    id: 'cogs',
    name: 'Cost of goods sold (COGS)',
    description:
      'Historical unit cost of net kept jerseys sold. Never substitutes current catalogue cost or zero for missing historical costs.',
    formula:
      'SUM(snapshot.unitCost × (quantity − returnedQuantity)) where snapshot.unitCost is recorded',
    dataSource: 'Order item historical cost snapshots',
    requiredFields: ['items[].snapshot.unitCost'],
    dateAttribution: 'order_created',
    supportedDimensions: ['date', 'product', 'category'],
    format: 'currency',
    completenessRequirement:
      'Requires historical unitCost on order item snapshots; marked partial or unavailable when missing.',
  },
  gross_profit: {
    id: 'gross_profit',
    name: 'Gross profit',
    description:
      'Recognized net merchandise & personalization revenue on cost-covered items minus historical COGS.',
    formula: 'Covered net revenue − Historical COGS',
    dataSource: 'Order item snapshots',
    requiredFields: ['items[].snapshot.unitPrice', 'items[].snapshot.unitCost'],
    dateAttribution: 'order_created',
    supportedDimensions: ['date', 'product', 'category'],
    format: 'currency',
    completenessRequirement:
      'Calculated only for order lines with historical unitCost; never treats missing cost as zero.',
  },
  gross_margin: {
    id: 'gross_margin',
    name: 'Gross profit margin',
    description: 'Gross profit divided by net revenue of cost-covered order items.',
    formula: '(Gross profit ÷ Covered net revenue) × 100',
    dataSource: 'Order item snapshots',
    requiredFields: ['items[].snapshot.unitPrice', 'items[].snapshot.unitCost'],
    dateAttribution: 'order_created',
    supportedDimensions: ['date', 'product'],
    format: 'percent',
    completenessRequirement: 'Requires positive covered net revenue and historical unitCost.',
  },
  orders_count: {
    id: 'orders_count',
    name: 'Total orders',
    description: 'Number of non-cancelled recognized orders placed in the selected period.',
    formula: 'COUNT(orders) where status != cancelled and payment is confirmed',
    dataSource: 'Orders',
    requiredFields: ['id', 'createdAt', 'status', 'paymentStatus'],
    dateAttribution: 'order_created',
    supportedDimensions: ['date', 'source', 'region', 'segment'],
    format: 'number',
    completenessRequirement: 'Complete.',
  },
  aov: {
    id: 'aov',
    name: 'Average order value (AOV)',
    description: 'Total net sales divided by the number of recognized orders in the period.',
    formula: 'Total net sales ÷ Recognized order count',
    dataSource: 'Orders',
    requiredFields: ['total'],
    dateAttribution: 'order_created',
    supportedDimensions: ['date', 'source', 'region'],
    format: 'currency',
    completenessRequirement: 'Undefined (0 / N/A) when order count is zero.',
  },
  returning_customer_rate: {
    id: 'returning_customer_rate',
    name: 'Returning customer rate',
    description:
      'Percentage of purchasing customers in the period who have at least one earlier recognized order.',
    formula: '(Purchasing customers with prior order ÷ Total purchasing customers in period) × 100',
    dataSource: 'Orders & Customers',
    requiredFields: ['customer.phone', 'customer.accountId', 'createdAt'],
    dateAttribution: 'order_created',
    supportedDimensions: ['date', 'segment'],
    format: 'percent',
    completenessRequirement:
      'Grouped by verified accountId when present, falling back to normalized phone in local dev.',
  },
  inventory_cost_value: {
    id: 'inventory_cost_value',
    name: 'Inventory cost valuation',
    description:
      'Physical on-hand units multiplied by recorded unit cost (never substitutes retail selling price).',
    formula: 'SUM(balance.onHand × product.cost) where product.cost != null',
    dataSource: 'Inventory balances & Catalogue costs',
    requiredFields: ['balances[].onHand', 'products[].cost'],
    dateAttribution: 'inventory_snapshot',
    supportedDimensions: ['location', 'category', 'product', 'club'],
    format: 'currency',
    completenessRequirement: 'Partial or unavailable when stocked products lack unit cost.',
  },
  sell_through_rate: {
    id: 'sell_through_rate',
    name: 'Sell-through rate',
    description:
      'Units sold during the period divided by units available for sale (units sold + ending available stock).',
    formula: 'Units sold ÷ (Units sold + Ending available units) × 100',
    dataSource: 'Orders & Verified inventory balances',
    requiredFields: ['balances', 'items[].quantity'],
    dateAttribution: 'order_created',
    supportedDimensions: ['product', 'category', 'size'],
    format: 'percent',
    completenessRequirement: 'Requires verified inventory initialization.',
  },
};

export type DataCompletenessStatus = 'complete' | 'partial' | 'unavailable' | 'not-applicable';

export type CompletenessMetric = {
  value: number | null;
  previous: number | null;
  changePct: number | null;
  status: DataCompletenessStatus;
  coveragePct?: number;
  missingCount?: number;
  note?: string;
};

export function computeMetricDelta(
  current: number | null,
  previous: number | null,
  hasComparison: boolean,
): number | null {
  if (!hasComparison || current === null || previous === null || previous === 0) {
    // Never divide by zero or invent growth when prior period was 0
    return null;
  }
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function makeMetric(
  value: number | null,
  previous: number | null,
  hasComparison: boolean,
  status: DataCompletenessStatus = 'complete',
  extra?: { coveragePct?: number; missingCount?: number; note?: string },
): CompletenessMetric {
  return {
    value,
    previous: hasComparison ? previous : null,
    changePct: computeMetricDelta(value, previous, hasComparison),
    status,
    ...extra,
  };
}

export type AnalyticsFilters = {
  preset: DateRangePreset;
  from: string;
  to: string;
  compare: ComparisonMode;
  compareFrom: string;
  compareTo: string;
  granularity: TimeGranularity;
  productId: string;
  category: string;
  collectionId: string;
  teamId: string;
  leagueId: string;
  brandId: string;
  size: string;
  season: string;
  source: string;
  segmentId: string;
  region: string;
  locationId: string;
  paymentMethod: string;
  deliveryMethod: string;
};

export function defaultAnalyticsFilters(): AnalyticsFilters {
  return {
    preset: '30d',
    from: '',
    to: '',
    compare: 'previous-period',
    compareFrom: '',
    compareTo: '',
    granularity: 'auto',
    productId: '',
    category: '',
    collectionId: '',
    teamId: '',
    leagueId: '',
    brandId: '',
    size: '',
    season: '',
    source: '',
    segmentId: '',
    region: '',
    locationId: '',
    paymentMethod: '',
    deliveryMethod: '',
  };
}

export function parseAnalyticsFilters(
  raw: Record<string, string | string[] | undefined>,
): AnalyticsFilters {
  const str = (k: string) => {
    const v = raw[k];
    return typeof v === 'string' ? v.trim() : Array.isArray(v) ? (v[0]?.trim() ?? '') : '';
  };
  const base = defaultAnalyticsFilters();
  const presetRaw = str('range') || str('preset');
  const preset = dateRangePresets.some(([id]) => id === presetRaw)
    ? (presetRaw as DateRangePreset)
    : base.preset;
  const cmpRaw = str('compare');
  const compare = comparisonModes.some(([id]) => id === cmpRaw)
    ? (cmpRaw as ComparisonMode)
    : base.compare;
  const granRaw = str('granularity');
  const granularity = timeGranularities.some(([id]) => id === granRaw)
    ? (granRaw as TimeGranularity)
    : base.granularity;

  return {
    preset,
    from: /^\d{4}-\d{2}-\d{2}$/.test(str('from')) ? str('from') : '',
    to: /^\d{4}-\d{2}-\d{2}$/.test(str('to')) ? str('to') : '',
    compare,
    compareFrom: /^\d{4}-\d{2}-\d{2}$/.test(str('compareFrom')) ? str('compareFrom') : '',
    compareTo: /^\d{4}-\d{2}-\d{2}$/.test(str('compareTo')) ? str('compareTo') : '',
    granularity,
    productId: str('productId'),
    category: str('category'),
    collectionId: str('collectionId'),
    teamId: str('teamId'),
    leagueId: str('leagueId'),
    brandId: str('brandId'),
    size: str('size'),
    season: str('season'),
    source: str('source'),
    segmentId: str('segmentId'),
    region: str('region'),
    locationId: str('locationId'),
    paymentMethod: str('paymentMethod'),
    deliveryMethod: str('deliveryMethod'),
  };
}

export function serializeAnalyticsFilters(filters: Partial<AnalyticsFilters>): string {
  const defaults = defaultAnalyticsFilters();
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v && v !== defaults[k as keyof AnalyticsFilters]) {
      params.set(k === 'preset' ? 'range' : k, String(v));
    } else if (k === 'preset' && v && v !== '30d') {
      params.set('range', String(v));
    } else if (k === 'compare' && v && v !== 'previous-period') {
      params.set('compare', String(v));
    }
  }
  return params.toString();
}

/** Converts UTC timestamp (ms) to YYYY-MM-DD in Africa/Dar_es_Salaam (UTC+03:00). */
export function toEatDateString(utcMs: number): string {
  return new Date(utcMs + EAT_OFFSET_MS).toISOString().slice(0, 10);
}

/** Start of YYYY-MM-DD in Africa/Dar_es_Salaam as UTC epoch ms. */
export function eatDayStartMs(ymd: string): number {
  return Date.parse(`${ymd}T00:00:00+03:00`);
}

/** End of YYYY-MM-DD (inclusive 23:59:59.999) in Africa/Dar_es_Salaam as UTC epoch ms. */
export function eatDayEndMs(ymd: string): number {
  return Date.parse(`${ymd}T23:59:59.999+03:00`);
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const ms = Date.parse(`${ymd}T12:00:00Z`) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export type ResolvedWindow = {
  startYmd: string;
  endYmd: string;
  startMs: number;
  endMs: number;
  days: number;
  granularity: ConcreteGranularity;
  comparison: {
    enabled: boolean;
    startYmd: string;
    endYmd: string;
    startMs: number;
    endMs: number;
  };
};

export function resolveAnalyticsWindow(
  filters: AnalyticsFilters,
  nowIso = new Date().toISOString(),
): ResolvedWindow {
  const todayYmd = toEatDateString(Date.parse(nowIso));
  const [yrStr, moStr] = todayYmd.split('-');
  const yr = Number(yrStr);
  const mo = Number(moStr);

  let startYmd = todayYmd;
  let endYmd = todayYmd;

  switch (filters.preset) {
    case 'today':
      startYmd = todayYmd;
      endYmd = todayYmd;
      break;
    case 'yesterday':
      startYmd = addDaysYmd(todayYmd, -1);
      endYmd = startYmd;
      break;
    case '7d':
      startYmd = addDaysYmd(todayYmd, -6);
      endYmd = todayYmd;
      break;
    case '30d':
      startYmd = addDaysYmd(todayYmd, -29);
      endYmd = todayYmd;
      break;
    case '90d':
      startYmd = addDaysYmd(todayYmd, -89);
      endYmd = todayYmd;
      break;
    case '365d':
      startYmd = addDaysYmd(todayYmd, -364);
      endYmd = todayYmd;
      break;
    case 'this-month':
      startYmd = `${yrStr}-${moStr}-01`;
      endYmd = todayYmd;
      break;
    case 'last-month': {
      const prevMo = mo === 1 ? 12 : mo - 1;
      const prevYr = mo === 1 ? yr - 1 : yr;
      const lastDay = new Date(Date.UTC(prevYr, prevMo, 0)).getUTCDate();
      startYmd = `${prevYr}-${String(prevMo).padStart(2, '0')}-01`;
      endYmd = `${prevYr}-${String(prevMo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      break;
    }
    case 'this-quarter': {
      const qStartMo = Math.floor((mo - 1) / 3) * 3 + 1;
      startYmd = `${yrStr}-${String(qStartMo).padStart(2, '0')}-01`;
      endYmd = todayYmd;
      break;
    }
    case 'this-year':
      startYmd = `${yrStr}-01-01`;
      endYmd = todayYmd;
      break;
    case 'custom':
      startYmd = filters.from || addDaysYmd(todayYmd, -29);
      endYmd = filters.to && filters.to >= startYmd ? filters.to : todayYmd;
      break;
  }

  const startMs = eatDayStartMs(startYmd);
  const endMs = eatDayEndMs(endYmd);
  const days = Math.max(
    1,
    Math.round((eatDayStartMs(endYmd) - eatDayStartMs(startYmd)) / 86_400_000) + 1,
  );

  let granularity: ConcreteGranularity;
  if (filters.granularity !== 'auto') {
    granularity = filters.granularity;
  } else if (days <= 1) {
    granularity = 'hour';
  } else if (days <= 45) {
    granularity = 'day';
  } else if (days <= 135) {
    granularity = 'week';
  } else if (days <= 550) {
    granularity = 'month';
  } else {
    granularity = 'quarter';
  }

  let cmpEnabled = filters.compare !== 'none';
  let cmpStartYmd = addDaysYmd(startYmd, -days);
  let cmpEndYmd = addDaysYmd(startYmd, -1);

  if (filters.compare === 'previous-month') {
    cmpStartYmd = addDaysYmd(startYmd, -30);
    cmpEndYmd = addDaysYmd(endYmd, -30);
  } else if (filters.compare === 'previous-year') {
    cmpStartYmd = addDaysYmd(startYmd, -365);
    cmpEndYmd = addDaysYmd(endYmd, -365);
  } else if (filters.compare === 'custom') {
    if (filters.compareFrom && filters.compareTo && filters.compareTo >= filters.compareFrom) {
      cmpStartYmd = filters.compareFrom;
      cmpEndYmd = filters.compareTo;
    } else {
      cmpEnabled = false;
    }
  }

  return {
    startYmd,
    endYmd,
    startMs,
    endMs,
    days,
    granularity,
    comparison: {
      enabled: cmpEnabled,
      startYmd: cmpStartYmd,
      endYmd: cmpEndYmd,
      startMs: eatDayStartMs(cmpStartYmd),
      endMs: eatDayEndMs(cmpEndYmd),
    },
  };
}

export type BucketWindow = {
  key: string;
  label: string;
  startYmd: string;
  endYmd: string;
  startMs: number;
  endMs: number;
};

export function buildTimeBuckets(
  win: { startYmd: string; endYmd: string; startMs: number; endMs: number },
  granularity: ConcreteGranularity,
): BucketWindow[] {
  const buckets: BucketWindow[] = [];

  if (granularity === 'hour') {
    for (let h = 0; h < 24; h++) {
      const s = win.startMs + h * 3600_000;
      const e = s + 3600_000 - 1;
      const hh = String(h).padStart(2, '0');
      buckets.push({
        key: `${win.startYmd}T${hh}`,
        label: `${hh}:00`,
        startYmd: win.startYmd,
        endYmd: win.startYmd,
        startMs: s,
        endMs: e,
      });
    }
    return buckets;
  }

  if (granularity === 'day') {
    let cur = win.startYmd;
    while (cur <= win.endYmd) {
      buckets.push({
        key: cur,
        label: cur.slice(5),
        startYmd: cur,
        endYmd: cur,
        startMs: eatDayStartMs(cur),
        endMs: eatDayEndMs(cur),
      });
      cur = addDaysYmd(cur, 1);
    }
    return buckets;
  }

  if (granularity === 'week') {
    let cur = win.startYmd;
    while (cur <= win.endYmd) {
      const endCandidate = addDaysYmd(cur, 6);
      const end = endCandidate <= win.endYmd ? endCandidate : win.endYmd;
      buckets.push({
        key: cur,
        label: cur.slice(5),
        startYmd: cur,
        endYmd: end,
        startMs: eatDayStartMs(cur),
        endMs: eatDayEndMs(end),
      });
      cur = addDaysYmd(cur, 7);
    }
    return buckets;
  }

  // month / quarter / year
  let [y, m] = win.startYmd.split('-').map(Number);
  const [endY, endM] = win.endYmd.split('-').map(Number);
  while (y < endY || (y === endY && m <= endM)) {
    const stepMonths = granularity === 'year' ? 12 : granularity === 'quarter' ? 3 : 1;
    const sYmd =
      `${y}-${String(m).padStart(2, '0')}-01` < win.startYmd
        ? win.startYmd
        : `${y}-${String(m).padStart(2, '0')}-01`;
    let nextY = y;
    let nextM = m + stepMonths;
    while (nextM > 12) {
      nextM -= 12;
      nextY += 1;
    }
    const lastDayPrev = new Date(Date.UTC(nextY, nextM - 1, 0)).getUTCDate();
    const rawEndMonth = nextM === 1 ? 12 : nextM - 1;
    const rawEndYear = nextM === 1 ? nextY - 1 : nextY;
    const candidateEnd = `${rawEndYear}-${String(rawEndMonth).padStart(2, '0')}-${String(lastDayPrev).padStart(2, '0')}`;
    const eYmd = candidateEnd > win.endYmd ? win.endYmd : candidateEnd;
    const label =
      granularity === 'year'
        ? String(y)
        : granularity === 'quarter'
          ? `${y} Q${Math.floor((m - 1) / 3) + 1}`
          : `${y}-${String(m).padStart(2, '0')}`;
    buckets.push({
      key: label,
      label,
      startYmd: sYmd,
      endYmd: eYmd,
      startMs: eatDayStartMs(sYmd),
      endMs: eatDayEndMs(eYmd),
    });
    y = nextY;
    m = nextM;
  }
  return buckets;
}
