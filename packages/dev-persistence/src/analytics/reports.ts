import { randomUUID } from 'node:crypto';
import { formatPrice } from '@jerseytz/domain';
import { variantInventoryRow } from '../inventory/model.ts';
import { buildFullAnalyticsReport, isRecognizedOrder, type AnalyticsDataset } from './engine.ts';
import {
  ANALYTICS_TIMEZONE,
  defaultAnalyticsFilters,
  resolveAnalyticsWindow,
  type AnalyticsFilters,
  type DateRangePreset,
} from './metrics.ts';

export class ReportError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const reportCategories = [
  ['sales', 'Sales'],
  ['finance', 'Finance'],
  ['products', 'Products'],
  ['football', 'Football demand'],
  ['inventory', 'Inventory'],
  ['customers', 'Customers'],
  ['personalization', 'Personalization'],
  ['marketing', 'Marketing'],
  ['payments', 'Payments'],
  ['delivery', 'Delivery'],
  ['storefront', 'Storefront'],
] as const;
export type ReportCategory = (typeof reportCategories)[number][0];

export type PredefinedReportDef = {
  id: string;
  name: string;
  description: string;
  category: ReportCategory;
  defaultPreset?: DateRangePreset;
  defaultGranularity?: AnalyticsFilters['granularity'];
  sensitive?: boolean;
};

export const PREDEFINED_REPORTS: readonly PredefinedReportDef[] = [
  {
    id: 'daily-sales',
    name: 'Daily sales report',
    description:
      'Day-by-day orders, units sold, gross sales, discounts, returns and net sales in TZS.',
    category: 'sales',
    defaultPreset: '30d',
    defaultGranularity: 'day',
  },
  {
    id: 'weekly-sales',
    name: 'Weekly sales report',
    description: 'Weekly recognized sales, order volume and average order value trends.',
    category: 'sales',
    defaultPreset: '90d',
    defaultGranularity: 'week',
  },
  {
    id: 'monthly-sales',
    name: 'Monthly sales report',
    description: 'Monthly revenue, discounts, returns and net sales across the year.',
    category: 'sales',
    defaultPreset: '365d',
    defaultGranularity: 'month',
  },
  {
    id: 'financial-summary',
    name: 'Financial & margin summary',
    description:
      'Recognized net sales, historical COGS coverage, known gross profit, collected payments and refunds.',
    category: 'finance',
    defaultPreset: '30d',
    defaultGranularity: 'day',
    sensitive: true,
  },
  {
    id: 'product-performance',
    name: 'Product performance report',
    description:
      'Jersey-level units sold, net sales, average selling price, return rate and available stock.',
    category: 'products',
  },
  {
    id: 'club-performance',
    name: 'Club performance report',
    description: 'Football club jersey demand ranked by net sales, units sold and unique buyers.',
    category: 'football',
  },
  {
    id: 'league-performance',
    name: 'League performance report',
    description: 'Sales and unit volume aggregated across configured football leagues.',
    category: 'football',
  },
  {
    id: 'size-demand',
    name: 'Size demand report',
    description:
      'Jersey size distribution across recognized orders to guide size-curve replenishment.',
    category: 'football',
  },
  {
    id: 'inventory-valuation',
    name: 'Inventory valuation report',
    description:
      'Physical stock, available units and recorded unit-cost valuation by product and location.',
    category: 'inventory',
    sensitive: true,
  },
  {
    id: 'low-stock',
    name: 'Low-stock & out-of-stock report',
    description: 'Tracked variants at or below reorder threshold requiring replenishment review.',
    category: 'inventory',
  },
  {
    id: 'stock-movements',
    name: 'Stock movement report',
    description:
      'Chronological ledger of stock receipts, adjustments, reservations, transfers and fulfillments.',
    category: 'inventory',
  },
  {
    id: 'customer-spending',
    name: 'Customer spending report',
    description:
      'Authorized customer-level order count, observed net spending, AOV and purchase dates.',
    category: 'customers',
    sensitive: true,
  },
  {
    id: 'customer-retention',
    name: 'Customer retention cohort report',
    description: 'Monthly first-purchase cohorts and repeat purchasing across M+1 to M+3.',
    category: 'customers',
  },
  {
    id: 'personalization-revenue',
    name: 'Personalization revenue report',
    description:
      'Custom & player printing volume, printing fees, production times and jersey number demand.',
    category: 'personalization',
  },
  {
    id: 'discount-performance',
    name: 'Discount performance report',
    description:
      'Promo code and automatic promotion redemptions, discount value and associated order sales.',
    category: 'marketing',
  },
  {
    id: 'payment-reconciliation',
    name: 'Payment reconciliation report',
    description:
      'Payment method attempts, confirmed collections, provider fees and reconciliation statuses.',
    category: 'payments',
    sensitive: true,
  },
  {
    id: 'refund-report',
    name: 'Refund report',
    description:
      'Requested, processing and completed refunds with reasons, methods and TZS amounts.',
    category: 'payments',
    sensitive: true,
  },
  {
    id: 'delivery-performance',
    name: 'Delivery performance report',
    description: 'Courier & dispatch provider completion rates, transit hours and delivery fees.',
    category: 'delivery',
  },
];

export type ReportColumn = {
  key: string;
  label: string;
  align?: 'left' | 'right';
  format?: 'currency' | 'number' | 'percent' | 'text';
};

export type GeneratedReportResult = {
  id: string;
  title: string;
  description: string;
  category: string;
  generatedAt: string;
  periodLabel: string;
  summary: { label: string; value: string }[];
  columns: ReportColumn[];
  rows: Record<string, string | number | null>[];
  chartSeries?: { label: string; value: number }[];
  completenessNotes: string[];
};

/**
 * Protects exported CSV files against spreadsheet formula injection (=, +, -, @, \t, \r)
 * on text fields while preserving genuine numeric cells cleanly.
 */
export function sanitizeSpreadsheetCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const str = String(value);
  // Prefix dangerous leading formula characters on strings with a single quote
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function serializeFormulaSafeCsv(
  columns: readonly ReportColumn[],
  rows: readonly Record<string, string | number | null>[],
): string {
  const header = columns.map(c => sanitizeSpreadsheetCell(c.label)).join(',');
  const lines = rows.map(row => columns.map(c => sanitizeSpreadsheetCell(row[c.key])).join(','));
  return [header, ...lines].join('\n');
}

export function generatePredefinedReport(
  reportId: string,
  data: AnalyticsDataset,
  baseFilters: AnalyticsFilters,
  nowIso = new Date().toISOString(),
): GeneratedReportResult {
  const def = PREDEFINED_REPORTS.find(r => r.id === reportId);
  if (!def) throw new ReportError(`Unknown predefined report "${reportId}".`, 404);

  const effectiveFilters: AnalyticsFilters = {
    ...baseFilters,
    preset:
      baseFilters.preset === '30d' && def.defaultPreset ? def.defaultPreset : baseFilters.preset,
    granularity:
      baseFilters.granularity === 'auto' && def.defaultGranularity
        ? def.defaultGranularity
        : baseFilters.granularity,
  };
  const report = buildFullAnalyticsReport(data, effectiveFilters, { nowIso });
  const periodLabel = `${report.window.startYmd} to ${report.window.endYmd} (${ANALYTICS_TIMEZONE})`;

  switch (reportId) {
    case 'daily-sales':
    case 'weekly-sales':
    case 'monthly-sales': {
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [
          { label: 'Total orders', value: String(report.kpis.ordersCount.value ?? 0) },
          { label: 'Units sold', value: String(report.kpis.unitsSold.value ?? 0) },
          { label: 'Net sales (TZS)', value: formatPrice(report.kpis.netSales.value ?? 0) },
          { label: 'Average order value', value: formatPrice(report.kpis.aov.value ?? 0) },
        ],
        columns: [
          { key: 'period', label: 'Period' },
          { key: 'orders', label: 'Orders', align: 'right', format: 'number' },
          { key: 'units', label: 'Units sold', align: 'right', format: 'number' },
          { key: 'grossSales', label: 'Gross sales (TZS)', align: 'right', format: 'currency' },
          { key: 'discounts', label: 'Discounts (TZS)', align: 'right', format: 'currency' },
          { key: 'returns', label: 'Returns (TZS)', align: 'right', format: 'currency' },
          { key: 'netSales', label: 'Net sales (TZS)', align: 'right', format: 'currency' },
          { key: 'aov', label: 'AOV (TZS)', align: 'right', format: 'currency' },
        ],
        rows: report.timeSeries.map(pt => ({
          period: pt.startYmd === pt.endYmd ? pt.startYmd : `${pt.startYmd} – ${pt.endYmd}`,
          orders: pt.orders,
          units: pt.units,
          grossSales: pt.grossSales,
          discounts: pt.discounts,
          returns: pt.returns,
          netSales: pt.netSales,
          aov: pt.aov,
        })),
        chartSeries: report.timeSeries.map(pt => ({ label: pt.label, value: pt.netSales })),
        completenessNotes: [
          'Sales attributed to order creation date using historical line snapshots.',
        ],
      };
    }

    case 'financial-summary': {
      const notes = [
        'Management report only — not an audited financial statement or tax filing.',
        ...(report.kpis.grossProfit.note ? [report.kpis.grossProfit.note] : []),
      ];
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [
          { label: 'Net sales', value: formatPrice(report.kpis.netSales.value ?? 0) },
          {
            label: 'Collected payments',
            value: formatPrice(report.kpis.collectedPayments.value ?? 0),
          },
          {
            label: 'Completed refunds',
            value: formatPrice(report.kpis.completedRefunds.value ?? 0),
          },
          {
            label: 'Known gross profit',
            value:
              report.kpis.grossProfit.value !== null
                ? formatPrice(report.kpis.grossProfit.value)
                : 'Unavailable (missing unit costs)',
          },
        ],
        columns: [
          { key: 'period', label: 'Period' },
          { key: 'grossSales', label: 'Gross sales (TZS)', align: 'right', format: 'currency' },
          { key: 'discounts', label: 'Discounts (TZS)', align: 'right', format: 'currency' },
          { key: 'returns', label: 'Returns (TZS)', align: 'right', format: 'currency' },
          { key: 'netSales', label: 'Net sales (TZS)', align: 'right', format: 'currency' },
          { key: 'cogs', label: 'Known COGS (TZS)', align: 'right', format: 'currency' },
          {
            key: 'grossProfit',
            label: 'Known gross profit (TZS)',
            align: 'right',
            format: 'currency',
          },
          {
            key: 'collected',
            label: 'Collected payments (TZS)',
            align: 'right',
            format: 'currency',
          },
          { key: 'refunds', label: 'Completed refunds (TZS)', align: 'right', format: 'currency' },
        ],
        rows: report.timeSeries.map(pt => ({
          period: pt.startYmd === pt.endYmd ? pt.startYmd : `${pt.startYmd} – ${pt.endYmd}`,
          grossSales: pt.grossSales,
          discounts: pt.discounts,
          returns: pt.returns,
          netSales: pt.netSales,
          cogs: pt.cogs,
          grossProfit: pt.grossProfit,
          collected: pt.collectedPayments,
          refunds: pt.refunds,
        })),
        chartSeries: report.timeSeries.map(pt => ({
          label: pt.label,
          value: pt.collectedPayments,
        })),
        completenessNotes: notes,
      };
    }

    case 'product-performance': {
      const sorted = [...report.products.rows].sort((a, b) => b.netSales - a.netSales);
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [
          {
            label: 'Products with sales',
            value: String(sorted.filter(r => r.unitsSold > 0).length),
          },
          { label: 'Units sold', value: String(report.kpis.unitsSold.value ?? 0) },
          { label: 'Products without sales', value: String(report.products.withoutSalesCount) },
        ],
        columns: [
          { key: 'name', label: 'Product' },
          { key: 'team', label: 'Team' },
          { key: 'season', label: 'Season' },
          { key: 'edition', label: 'Edition' },
          { key: 'units', label: 'Units sold', align: 'right', format: 'number' },
          { key: 'netSales', label: 'Net sales (TZS)', align: 'right', format: 'currency' },
          { key: 'asp', label: 'Avg selling price (TZS)', align: 'right', format: 'currency' },
          { key: 'returnRate', label: 'Return rate (%)', align: 'right', format: 'percent' },
          { key: 'stock', label: 'Available stock', align: 'right', format: 'number' },
        ],
        rows: sorted.map(r => ({
          name: r.name,
          team: r.teamName,
          season: r.season,
          edition: r.edition,
          units: r.unitsSold,
          netSales: r.netSales,
          asp: r.avgSellingPrice,
          returnRate: Number(r.returnRate.toFixed(1)),
          stock: r.availableStock,
        })),
        chartSeries: sorted.slice(0, 8).map(r => ({ label: r.name, value: r.netSales })),
        completenessNotes: [],
      };
    }

    case 'club-performance': {
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [
          { label: 'Clubs tracked', value: String(report.football.clubs.length) },
          {
            label: 'Club units sold',
            value: String(report.football.clubs.reduce((s, c) => s + c.unitsSold, 0)),
          },
        ],
        columns: [
          { key: 'club', label: 'Club' },
          { key: 'league', label: 'League' },
          { key: 'units', label: 'Units sold', align: 'right', format: 'number' },
          { key: 'netSales', label: 'Net sales (TZS)', align: 'right', format: 'currency' },
          { key: 'buyers', label: 'Purchasing customers', align: 'right', format: 'number' },
          { key: 'share', label: 'Revenue share (%)', align: 'right', format: 'percent' },
          { key: 'stock', label: 'Available stock', align: 'right', format: 'number' },
        ],
        rows: report.football.clubs.map(c => ({
          club: c.name,
          league: c.leagueName,
          units: c.unitsSold,
          netSales: c.netSales,
          buyers: c.customersCount,
          share: Number(c.revenueSharePct.toFixed(1)),
          stock: c.availableStock,
        })),
        chartSeries: report.football.clubs.map(c => ({ label: c.name, value: c.netSales })),
        completenessNotes: [
          'Reflects merchandise purchasing activity, not verified supporter allegiance.',
        ],
      };
    }

    case 'league-performance': {
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [{ label: 'Configured leagues', value: String(report.football.leagues.length) }],
        columns: [
          { key: 'league', label: 'League' },
          { key: 'country', label: 'Country' },
          { key: 'clubs', label: 'Clubs', align: 'right', format: 'number' },
          { key: 'units', label: 'Units sold', align: 'right', format: 'number' },
          { key: 'netSales', label: 'Net sales (TZS)', align: 'right', format: 'currency' },
        ],
        rows: report.football.leagues.map(l => ({
          league: l.name,
          country: l.country,
          clubs: l.clubsCount,
          units: l.unitsSold,
          netSales: l.netSales,
        })),
        chartSeries: report.football.leagues.map(l => ({ label: l.name, value: l.netSales })),
        completenessNotes: [],
      };
    }

    case 'size-demand': {
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [{ label: 'Total units sold', value: String(report.kpis.unitsSold.value ?? 0) }],
        columns: [
          { key: 'size', label: 'Jersey size' },
          { key: 'units', label: 'Units sold', align: 'right', format: 'number' },
          { key: 'netSales', label: 'Net sales (TZS)', align: 'right', format: 'currency' },
        ],
        rows: report.products.bySize.map(s => ({
          size: s.size,
          units: s.units,
          netSales: s.netSales,
        })),
        chartSeries: report.products.bySize.map(s => ({ label: `Size ${s.size}`, value: s.units })),
        completenessNotes: [],
      };
    }

    case 'inventory-valuation':
    case 'low-stock': {
      const onlyLow = reportId === 'low-stock';
      const vRows = data.catalogue.products
        .flatMap(p =>
          p.variants.map(v => {
            const r = variantInventoryRow(data.catalogue, data.inventory, p, v);
            return { p, v, r };
          }),
        )
        .filter(({ r }) => !onlyLow || r.status === 'low-stock' || r.status === 'out-of-stock');

      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel: `Current inventory snapshot (${nowIso.slice(0, 10)})`,
        summary: [
          { label: 'Physical units', value: String(report.inventory.totalPhysicalUnits) },
          { label: 'Available units', value: String(report.inventory.totalAvailableUnits) },
          {
            label: 'Known cost valuation',
            value:
              report.inventory.costCoveredVariantCount > 0
                ? formatPrice(report.inventory.knownInventoryCostValue)
                : 'Unavailable (costs unconfigured)',
          },
        ],
        columns: [
          { key: 'sku', label: 'SKU' },
          { key: 'product', label: 'Product' },
          { key: 'size', label: 'Size' },
          { key: 'status', label: 'Stock status' },
          { key: 'onHand', label: 'On hand', align: 'right', format: 'number' },
          { key: 'available', label: 'Available', align: 'right', format: 'number' },
          { key: 'unitCost', label: 'Unit cost (TZS)', align: 'right', format: 'currency' },
          { key: 'totalCost', label: 'Cost value (TZS)', align: 'right', format: 'currency' },
        ],
        rows: vRows.map(({ p, v, r }) => ({
          sku: v.sku,
          product: p.name,
          size: v.size,
          status: r.status,
          onHand: r.verified ? r.onHand : null,
          available: r.verified ? r.available : null,
          unitCost: p.cost,
          totalCost: r.verified && p.cost !== null ? r.onHand * p.cost : null,
        })),
        completenessNotes: [
          'Inventory cost valuation never substitutes retail selling prices for missing unit costs.',
        ],
      };
    }

    case 'stock-movements': {
      const movs = data.inventory.movements.filter(m => {
        const mt = Date.parse(m.date);
        return !Number.isNaN(mt) && mt >= report.window.startMs && mt <= report.window.endMs;
      });
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [
          { label: 'Movements in range', value: String(movs.length) },
          { label: 'Units received', value: String(report.inventory.movementsReceivedInPeriod) },
          { label: 'Units fulfilled', value: String(report.inventory.movementsFulfilledInPeriod) },
        ],
        columns: [
          { key: 'reference', label: 'Reference' },
          { key: 'date', label: 'Date' },
          { key: 'sku', label: 'SKU' },
          { key: 'product', label: 'Product' },
          { key: 'location', label: 'Location' },
          { key: 'type', label: 'Movement type' },
          { key: 'delta', label: 'Delta', align: 'right', format: 'number' },
        ],
        rows: movs.map(m => ({
          reference: m.reference,
          date: m.date.slice(0, 16).replace('T', ' '),
          sku: m.sku,
          product: m.productName,
          location: m.locationName,
          type: m.type,
          delta: m.delta,
        })),
        completenessNotes: [],
      };
    }

    case 'customer-spending': {
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel: 'All-time observed recognized purchases',
        summary: [
          { label: 'Purchasing customers', value: String(report.customers.topCustomers.length) },
          {
            label: 'Repeat purchase rate',
            value: `${report.customers.repeatPurchaseRateAllTime.toFixed(1)}%`,
          },
          { label: 'Avg observed spend', value: formatPrice(report.customers.avgCustomerSpend) },
        ],
        columns: [
          { key: 'customer', label: 'Customer' },
          { key: 'orders', label: 'Orders', align: 'right', format: 'number' },
          {
            key: 'netSpend',
            label: 'Observed net spending (TZS)',
            align: 'right',
            format: 'currency',
          },
          { key: 'aov', label: 'Avg order value (TZS)', align: 'right', format: 'currency' },
          { key: 'firstOrder', label: 'First purchase' },
          { key: 'lastOrder', label: 'Last purchase' },
        ],
        rows: report.customers.topCustomers.map(c => ({
          customer: c.name,
          orders: c.orders,
          netSpend: c.netSpend,
          aov: c.orders > 0 ? Math.round(c.netSpend / c.orders) : 0,
          firstOrder: c.firstOrderAt.slice(0, 10),
          lastOrder: c.lastOrderAt.slice(0, 10),
        })),
        completenessNotes: [
          'Sensitive report: reflects historical observed spending, not a predictive lifetime value model.',
        ],
      };
    }

    case 'customer-retention': {
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel: 'Monthly first-order cohorts',
        summary: [{ label: 'Cohorts observed', value: String(report.customers.cohorts.length) }],
        columns: [
          { key: 'cohort', label: 'First purchase month' },
          { key: 'size', label: 'Cohort customers', align: 'right', format: 'number' },
          { key: 'm0', label: 'Month 0 (%)', align: 'right', format: 'percent' },
          { key: 'm1', label: 'Month +1 (%)', align: 'right', format: 'percent' },
          { key: 'm2', label: 'Month +2 (%)', align: 'right', format: 'percent' },
          { key: 'm3', label: 'Month +3 (%)', align: 'right', format: 'percent' },
        ],
        rows: report.customers.cohorts.map(c => ({
          cohort: c.cohortMonth,
          size: c.size,
          m0: c.size > 0 ? Number(((c.activeByOffset[0] / c.size) * 100).toFixed(1)) : 0,
          m1: c.size > 0 ? Number(((c.activeByOffset[1] / c.size) * 100).toFixed(1)) : 0,
          m2: c.size > 0 ? Number(((c.activeByOffset[2] / c.size) * 100).toFixed(1)) : 0,
          m3: c.size > 0 ? Number(((c.activeByOffset[3] / c.size) * 100).toFixed(1)) : 0,
        })),
        completenessNotes: [
          'Denominator is customers whose first recognized purchase occurred in the cohort month.',
        ],
      };
    }

    case 'personalization-revenue': {
      const pRows = report.products.rows
        .filter(r => r.personalizationUnits > 0)
        .sort((a, b) => b.personalizationRevenue - a.personalizationRevenue);
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [
          {
            label: 'Personalized jerseys',
            value: String(report.personalization.personalizedUnitsSold),
          },
          { label: 'Printing revenue', value: formatPrice(report.personalization.revenue) },
          { label: 'Attach rate', value: `${report.personalization.attachRatePct.toFixed(1)}%` },
        ],
        columns: [
          { key: 'product', label: 'Product' },
          { key: 'team', label: 'Team' },
          { key: 'units', label: 'Printed units', align: 'right', format: 'number' },
          { key: 'revenue', label: 'Printing revenue (TZS)', align: 'right', format: 'currency' },
        ],
        rows: pRows.map(r => ({
          product: r.name,
          team: r.teamName,
          units: r.personalizationUnits,
          revenue: r.personalizationRevenue,
        })),
        completenessNotes: [
          'Custom personal names entered by customers are excluded from aggregate reporting for privacy.',
        ],
      };
    }

    case 'discount-performance': {
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [
          { label: 'Total discount value', value: formatPrice(report.kpis.discounts.value ?? 0) },
          { label: 'Configured promotions', value: String(report.marketing.discounts.length) },
        ],
        columns: [
          { key: 'name', label: 'Promotion' },
          { key: 'code', label: 'Code' },
          { key: 'type', label: 'Type' },
          { key: 'redemptions', label: 'Redemptions', align: 'right', format: 'number' },
          {
            key: 'discountValue',
            label: 'Discount value (TZS)',
            align: 'right',
            format: 'currency',
          },
          {
            key: 'netSales',
            label: 'Associated net sales (TZS)',
            align: 'right',
            format: 'currency',
          },
          { key: 'aov', label: 'AOV (TZS)', align: 'right', format: 'currency' },
        ],
        rows: report.marketing.discounts.map(d => ({
          name: d.name,
          code: d.code,
          type: d.type,
          redemptions: d.redemptions,
          discountValue: d.discountValue,
          netSales: d.netSales,
          aov: d.aov,
        })),
        completenessNotes: [],
      };
    }

    case 'payment-reconciliation': {
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [
          {
            label: 'Collected payments',
            value: formatPrice(report.kpis.collectedPayments.value ?? 0),
          },
          { label: 'Unreconciled', value: String(report.payments.unreconciledCount) },
        ],
        columns: [
          { key: 'method', label: 'Payment method' },
          { key: 'attempts', label: 'Attempts', align: 'right', format: 'number' },
          { key: 'successful', label: 'Successful', align: 'right', format: 'number' },
          { key: 'failed', label: 'Failed', align: 'right', format: 'number' },
          { key: 'successRate', label: 'Attempt success (%)', align: 'right', format: 'percent' },
          { key: 'collected', label: 'Collected (TZS)', align: 'right', format: 'currency' },
          { key: 'refunds', label: 'Refunds (TZS)', align: 'right', format: 'currency' },
          { key: 'fees', label: 'Known fees (TZS)', align: 'right', format: 'currency' },
        ],
        rows: report.payments.methodsTable.map(m => ({
          method: m.method,
          attempts: m.attempts,
          successful: m.successful,
          failed: m.failed,
          successRate: Number(m.attemptSuccessRate.toFixed(1)),
          collected: m.collectedAmount,
          refunds: m.refundAmount,
          fees: m.knownFees,
        })),
        completenessNotes: [
          'Attempt success rate measures payment attempts, distinct from order-level completion.',
        ],
      };
    }

    case 'refund-report': {
      const rfds = data.payments.refunds.filter(r => {
        const t = Date.parse(r.createdAt);
        return !Number.isNaN(t) && t >= report.window.startMs && t <= report.window.endMs;
      });
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [
          { label: 'Refund records', value: String(rfds.length) },
          {
            label: 'Completed refund total',
            value: formatPrice(report.kpis.completedRefunds.value ?? 0),
          },
        ],
        columns: [
          { key: 'reference', label: 'Refund ref' },
          { key: 'order', label: 'Order' },
          { key: 'method', label: 'Method' },
          { key: 'reason', label: 'Reason' },
          { key: 'status', label: 'Status' },
          { key: 'amount', label: 'Amount (TZS)', align: 'right', format: 'currency' },
          { key: 'date', label: 'Created' },
        ],
        rows: rfds.map(r => ({
          reference: r.reference,
          order: r.orderReference,
          method: r.method,
          reason: r.reason,
          status: r.status,
          amount: r.amount,
          date: r.createdAt.slice(0, 10),
        })),
        completenessNotes: ['Only refunds in Completed status reduce net collected payments.'],
      };
    }

    case 'delivery-performance': {
      return {
        id: def.id,
        title: def.name,
        description: def.description,
        category: def.category,
        generatedAt: nowIso,
        periodLabel,
        summary: [
          { label: 'Total shipments', value: String(report.delivery.totalShipments) },
          { label: 'Delivered', value: String(report.delivery.deliveredCount) },
          { label: 'Exceptions', value: String(report.delivery.exceptionCount) },
        ],
        columns: [
          { key: 'provider', label: 'Delivery provider' },
          { key: 'type', label: 'Type' },
          { key: 'shipments', label: 'Shipments', align: 'right', format: 'number' },
          { key: 'delivered', label: 'Delivered', align: 'right', format: 'number' },
          { key: 'failed', label: 'Failed', align: 'right', format: 'number' },
          { key: 'completionRate', label: 'Completion (%)', align: 'right', format: 'percent' },
          { key: 'avgHours', label: 'Avg transit (hrs)', align: 'right', format: 'number' },
          { key: 'fees', label: 'Recorded fees (TZS)', align: 'right', format: 'currency' },
        ],
        rows: report.delivery.providers.map(p => ({
          provider: p.name,
          type: p.type,
          shipments: p.shipments,
          delivered: p.delivered,
          failed: p.failed,
          completionRate: Number(p.completionRate.toFixed(1)),
          avgHours: p.avgTransitHours !== null ? Number(p.avgTransitHours.toFixed(1)) : null,
          fees: p.recordedDeliveryFees,
        })),
        completenessNotes: [
          'Average transit hours include only delivered shipments with recorded dispatch and delivery timestamps.',
        ],
      };
    }

    default:
      throw new ReportError(`Unsupported report "${reportId}".`, 400);
  }
}

export const customDataSources = [
  ['orders', 'Orders'],
  ['products', 'Products'],
  ['inventory', 'Inventory'],
  ['customers', 'Customers'],
  ['payments', 'Payments'],
  ['refunds', 'Refunds'],
  ['personalization', 'Personalization'],
  ['shipments', 'Shipments'],
  ['discounts', 'Discounts'],
] as const;
export type CustomDataSource = (typeof customDataSources)[number][0];

export const CUSTOM_SOURCE_SCHEMA: Record<
  CustomDataSource,
  {
    dimensions: readonly [string, string][];
    metrics: readonly [string, string, ReportColumn['format']][];
  }
> = {
  orders: {
    dimensions: [
      ['date', 'Order date'],
      ['region', 'Region'],
      ['source', 'Order source'],
    ],
    metrics: [
      ['count', 'Order count', 'number'],
      ['units_sold', 'Units sold', 'number'],
      ['net_sales', 'Net sales (TZS)', 'currency'],
      ['aov', 'Average order value (TZS)', 'currency'],
    ],
  },
  products: {
    dimensions: [
      ['product', 'Product'],
      ['team', 'Team'],
      ['league', 'League'],
      ['brand', 'Brand'],
      ['size', 'Size'],
    ],
    metrics: [
      ['units_sold', 'Units sold', 'number'],
      ['net_sales', 'Net sales (TZS)', 'currency'],
      ['available_stock', 'Available stock', 'number'],
    ],
  },
  inventory: {
    dimensions: [
      ['product', 'Product'],
      ['size', 'Size'],
      ['location', 'Inventory location'],
    ],
    metrics: [
      ['available_stock', 'Available stock', 'number'],
      ['on_hand', 'Physical on-hand', 'number'],
      ['cost_value', 'Known cost value (TZS)', 'currency'],
    ],
  },
  customers: {
    dimensions: [['source', 'Acquisition order source']],
    metrics: [
      ['count', 'Customer count', 'number'],
      ['net_sales', 'Observed net spend (TZS)', 'currency'],
      ['aov', 'Avg spend per customer (TZS)', 'currency'],
    ],
  },
  payments: {
    dimensions: [
      ['payment_method', 'Payment method'],
      ['date', 'Confirmation date'],
    ],
    metrics: [
      ['count', 'Attempt count', 'number'],
      ['collected_payments', 'Collected payments (TZS)', 'currency'],
    ],
  },
  refunds: {
    dimensions: [
      ['payment_method', 'Refund method'],
      ['reason', 'Refund reason'],
    ],
    metrics: [
      ['count', 'Refund count', 'number'],
      ['refund_amount', 'Refund amount (TZS)', 'currency'],
    ],
  },
  personalization: {
    dimensions: [
      ['product', 'Product'],
      ['team', 'Team'],
    ],
    metrics: [
      ['count', 'Printed units', 'number'],
      ['personalization_revenue', 'Personalization revenue (TZS)', 'currency'],
    ],
  },
  shipments: {
    dimensions: [
      ['provider', 'Delivery provider'],
      ['region', 'Destination region'],
    ],
    metrics: [
      ['count', 'Shipment count', 'number'],
      ['delivered_count', 'Delivered count', 'number'],
    ],
  },
  discounts: {
    dimensions: [['discount', 'Discount code / promotion']],
    metrics: [
      ['count', 'Redemptions', 'number'],
      ['discount_amount', 'Discount value (TZS)', 'currency'],
      ['net_sales', 'Associated net sales (TZS)', 'currency'],
    ],
  },
};

export type CustomReportConfig = {
  id: string;
  name: string;
  dataSource: CustomDataSource;
  dimension: string;
  metrics: string[];
  preset: DateRangePreset;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  chartType: 'bar' | 'line' | 'table';
  createdAt: string;
  updatedAt: string;
};

export function validateCustomReportConfig(
  input: Partial<CustomReportConfig>,
): Omit<CustomReportConfig, 'id' | 'createdAt' | 'updatedAt'> {
  const name = (input.name ?? '').trim().slice(0, 120);
  if (!name) throw new ReportError('Enter a name for the custom report.');
  const ds = input.dataSource as CustomDataSource;
  const schema = CUSTOM_SOURCE_SCHEMA[ds];
  if (!schema) throw new ReportError('Select a valid report data source.');

  if (!schema.dimensions.some(([d]) => d === input.dimension)) {
    throw new ReportError(
      `Dimension "${input.dimension}" is not compatible with data source "${ds}".`,
    );
  }
  const metrics = (input.metrics ?? []).filter(m => schema.metrics.some(([id]) => id === m));
  if (!metrics.length) {
    throw new ReportError(`Select at least one valid metric for data source "${ds}".`);
  }

  const sortBy = metrics.includes(input.sortBy ?? '') ? input.sortBy! : metrics[0];
  const sortDir = input.sortDir === 'asc' ? 'asc' : 'desc';
  const chartType =
    input.chartType === 'line' || input.chartType === 'table' ? input.chartType : 'bar';
  const preset = input.preset ?? '30d';

  return {
    name,
    dataSource: ds,
    dimension: input.dimension!,
    metrics,
    preset,
    sortBy,
    sortDir,
    chartType,
  };
}

export function executeCustomReport(
  config: Omit<CustomReportConfig, 'id' | 'createdAt' | 'updatedAt'>,
  data: AnalyticsDataset,
  nowIso = new Date().toISOString(),
  overrideFilters?: Partial<AnalyticsFilters>,
): GeneratedReportResult {
  const validated = validateCustomReportConfig(config);
  const filters: AnalyticsFilters = {
    ...defaultAnalyticsFilters(),
    preset: validated.preset,
    ...overrideFilters,
  };
  const win = resolveAnalyticsWindow(filters, nowIso);
  const full = buildFullAnalyticsReport(data, filters, { nowIso });
  const schema = CUSTOM_SOURCE_SCHEMA[validated.dataSource];
  const dimLabel =
    schema.dimensions.find(([d]) => d === validated.dimension)?.[1] ?? validated.dimension;

  const grouped = new Map<string, Record<string, number>>();
  const add = (dimVal: string, vals: Record<string, number>) => {
    const key = dimVal || 'Unspecified';
    const cur = grouped.get(key) ?? {};
    for (const [mk, mv] of Object.entries(vals)) cur[mk] = (cur[mk] ?? 0) + mv;
    grouped.set(key, cur);
  };

  if (validated.dataSource === 'orders') {
    for (const o of data.orders.orders) {
      if (!isRecognizedOrder(o)) continue;
      const t = Date.parse(o.createdAt);
      if (t < win.startMs || t > win.endMs) continue;
      const dim =
        validated.dimension === 'date'
          ? o.createdAt.slice(0, 10)
          : validated.dimension === 'region'
            ? o.address.region
            : o.source;
      const units = o.items.reduce((s, i) => s + i.quantity, 0);
      add(dim, { count: 1, units_sold: units, net_sales: o.total });
    }
  } else if (validated.dataSource === 'products') {
    if (validated.dimension === 'size') {
      for (const s of full.products.bySize)
        add(s.size, { units_sold: s.units, net_sales: s.netSales, available_stock: 0 });
    } else if (validated.dimension === 'league') {
      for (const l of full.football.leagues)
        add(l.name, { units_sold: l.unitsSold, net_sales: l.netSales, available_stock: 0 });
    } else {
      for (const r of full.products.rows) {
        const dim =
          validated.dimension === 'team'
            ? r.teamName
            : validated.dimension === 'brand'
              ? r.brandName
              : r.name;
        add(dim, {
          units_sold: r.unitsSold,
          net_sales: r.netSales,
          available_stock: r.availableStock,
        });
      }
    }
  } else if (validated.dataSource === 'inventory') {
    if (validated.dimension === 'location') {
      for (const l of full.inventory.byLocation)
        add(l.name, {
          available_stock: l.available,
          on_hand: l.onHand,
          cost_value: l.knownCostValue,
        });
    } else {
      for (const p of data.catalogue.products) {
        for (const v of p.variants) {
          const r = variantInventoryRow(data.catalogue, data.inventory, p, v);
          if (!r.verified) continue;
          const dim = validated.dimension === 'size' ? v.size : p.name;
          add(dim, {
            available_stock: r.available,
            on_hand: r.onHand,
            cost_value: p.cost !== null ? r.onHand * p.cost : 0,
          });
        }
      }
    }
  } else if (validated.dataSource === 'customers') {
    for (const c of full.customers.topCustomers) {
      add(c.source, { count: 1, net_sales: c.netSpend });
    }
  } else if (validated.dataSource === 'payments') {
    for (const tx of data.payments.transactions) {
      const t = Date.parse(tx.confirmedAt ?? tx.createdAt);
      if (t < win.startMs || t > win.endMs) continue;
      const dim =
        validated.dimension === 'date' ? (tx.confirmedAt ?? tx.createdAt).slice(0, 10) : tx.method;
      add(dim, { count: 1, collected_payments: tx.status === 'successful' ? tx.amount : 0 });
    }
  } else if (validated.dataSource === 'refunds') {
    for (const r of data.payments.refunds) {
      const t = Date.parse(r.createdAt);
      if (t < win.startMs || t > win.endMs) continue;
      const dim = validated.dimension === 'reason' ? r.reason : r.method;
      add(dim, { count: 1, refund_amount: r.status === 'completed' ? r.amount : 0 });
    }
  } else if (validated.dataSource === 'personalization') {
    for (const r of full.products.rows) {
      if (r.personalizationUnits === 0) continue;
      const dim = validated.dimension === 'team' ? r.teamName : r.name;
      add(dim, {
        count: r.personalizationUnits,
        personalization_revenue: r.personalizationRevenue,
      });
    }
  } else if (validated.dataSource === 'shipments') {
    for (const s of data.delivery.shipments) {
      const t = Date.parse(s.createdAt);
      if (t < win.startMs || t > win.endMs) continue;
      const dim =
        validated.dimension === 'region' ? s.address.region : s.providerName || 'Unassigned';
      add(dim, { count: 1, delivered_count: s.status === 'delivered' ? 1 : 0 });
    }
  } else if (validated.dataSource === 'discounts') {
    for (const d of full.marketing.discounts) {
      add(`${d.name} (${d.code})`, {
        count: d.redemptions,
        discount_amount: d.discountValue,
        net_sales: d.netSales,
      });
    }
  }

  const rows: Record<string, string | number | null>[] = [...grouped.entries()].map(
    ([dimVal, agg]) => {
      const row: Record<string, string | number | null> = { dimension: dimVal };
      for (const m of validated.metrics) {
        if (m === 'aov') {
          row[m] = (agg.count ?? 0) > 0 ? Math.round((agg.net_sales ?? 0) / agg.count) : 0;
        } else {
          row[m] = agg[m] ?? 0;
        }
      }
      return row;
    },
  );

  rows.sort((a, b) => {
    const av = Number(a[validated.sortBy] ?? 0);
    const bv = Number(b[validated.sortBy] ?? 0);
    return validated.sortDir === 'asc' ? av - bv : bv - av;
  });

  const columns: ReportColumn[] = [
    { key: 'dimension', label: dimLabel },
    ...validated.metrics.map(m => {
      const meta = schema.metrics.find(([id]) => id === m)!;
      return { key: m, label: meta[1], align: 'right' as const, format: meta[2] };
    }),
  ];

  const primaryMetric = validated.metrics[0];
  return {
    id: 'custom-preview',
    title: validated.name,
    description: `Custom ${validated.dataSource} report grouped by ${dimLabel.toLowerCase()}.`,
    category: 'custom',
    generatedAt: nowIso,
    periodLabel: `${win.startYmd} to ${win.endYmd} (${ANALYTICS_TIMEZONE})`,
    summary: [{ label: 'Grouped rows', value: String(rows.length) }],
    columns,
    rows,
    chartSeries: rows
      .slice(0, 10)
      .map(r => ({ label: String(r.dimension ?? ''), value: Number(r[primaryMetric] ?? 0) })),
    completenessNotes: [
      'Generated via controlled JerseyTZ domain report builder (no raw SQL or incompatible joins).',
    ],
  };
}

export type ReportsSettings = {
  timezone: string;
  defaultDatePreset: DateRangePreset;
  slowMovingDays: number;
  csvIncludeBom: boolean;
};

export type ReportsState = {
  revision: number;
  savedReports: CustomReportConfig[];
  lastGeneratedAt: Record<string, string>;
  settings: ReportsSettings;
};

export function initialReportsState(): ReportsState {
  return {
    revision: 0,
    savedReports: [],
    lastGeneratedAt: {},
    settings: {
      timezone: ANALYTICS_TIMEZONE,
      defaultDatePreset: '30d',
      slowMovingDays: 30,
      csvIncludeBom: true,
    },
  };
}

export function saveCustomReportRecord(
  current: ReportsState,
  input: Partial<CustomReportConfig> & { id?: string },
): { state: ReportsState; report: CustomReportConfig } {
  const validated = validateCustomReportConfig(input);
  const state = structuredClone(current);
  const now = new Date().toISOString();
  const idx = input.id ? state.savedReports.findIndex(r => r.id === input.id) : -1;
  const prev = idx >= 0 ? state.savedReports[idx] : undefined;

  const rec: CustomReportConfig = {
    id: prev?.id ?? (input.id?.trim() || `rep-${randomUUID().slice(0, 8)}`),
    ...validated,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };
  if (idx >= 0) state.savedReports[idx] = rec;
  else state.savedReports.unshift(rec);
  return { state, report: rec };
}

export function duplicateCustomReportRecord(
  current: ReportsState,
  reportId: string,
): { state: ReportsState; report: CustomReportConfig } {
  const src = current.savedReports.find(r => r.id === reportId);
  if (!src) throw new ReportError('Saved report not found.', 404);
  const state = structuredClone(current);
  const now = new Date().toISOString();
  const copy: CustomReportConfig = {
    ...structuredClone(src),
    id: `rep-${randomUUID().slice(0, 8)}`,
    name: `${src.name} (Copy)`,
    createdAt: now,
    updatedAt: now,
  };
  state.savedReports.unshift(copy);
  return { state, report: copy };
}

export function deleteCustomReportRecord(current: ReportsState, reportId: string): ReportsState {
  const state = structuredClone(current);
  state.savedReports = state.savedReports.filter(r => r.id !== reportId);
  return state;
}
