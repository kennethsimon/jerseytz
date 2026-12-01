'use client';

import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { AlertTriangle, ArrowRight, CheckCircle2, Info, Shirt, Volleyball } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatPrice } from '../../lib/commerce';
import type { FullAnalyticsReport } from '../../lib/analytics/engine';
import { makeMetric, serializeAnalyticsFilters, type AnalyticsFilters } from '../../lib/analytics/metrics';
import {
  AnalyticsControlsBar,
  AnalyticsDrilldownDrawer,
  AnalyticsSubnav,
  DistributionBar,
  formatMetricValue,
  HorizontalBarList,
  MetricCard,
  PrintReportHeader,
  TimeSeriesChart,
  type FilterOptionSet,
} from './AnalyticsShared';

type WorkspaceProps = {
  report: FullAnalyticsReport;
  options: FilterOptionSet;
  hasLiveOrders: boolean;
};

/* =========================================================
   MODULE B — /admin/analytics (Business Analytics Overview)
   ========================================================= */
export function AnalyticsOverviewView({ report, options, hasLiveOrders }: WorkspaceProps) {
  const qs = serializeAnalyticsFilters(report.filters);
  const linkWithFilters = (href: string) => (qs ? `${href}?${qs}` : href);

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Business Analytics Overview"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Business analytics</h1>
          <p>Commercial, operational and financial performance across JerseyTZ ({report.window.startYmd} – {report.window.endYmd}).</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportScope="sales"
        hasLiveOrders={hasLiveOrders}
      />

      {!hasLiveOrders && (
        <div className="an-notice">
          <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Zero recognized live orders in local repository.</strong> Analytics workspaces never invent visitor, sales or revenue figures. Place a simulated storefront order or record a manual admin order to populate live transaction metrics.
          </div>
        </div>
      )}

      <section className="an-kpi-grid" aria-label="Executive KPIs">
        <MetricCard label="Total net sales" metric={report.kpis.netSales} format="currency" metricId="net_sales" />
        <MetricCard label="Collected payments" metric={report.kpis.collectedPayments} format="currency" metricId="collected_payments" />
        <MetricCard label="Total orders" metric={report.kpis.ordersCount} format="number" metricId="orders_count" />
        <MetricCard label="Average order value" metric={report.kpis.aov} format="currency" metricId="aov" />
        <MetricCard label="Known gross profit" metric={report.kpis.grossProfit} format="currency" metricId="gross_profit" />
        <MetricCard label="Returning customer rate" metric={report.kpis.returningCustomerRate} format="percent" metricId="returning_customer_rate" />
      </section>

      <TimeSeriesChart
        title="Performance over time"
        subtitle={`Interval: ${report.window.granularity} · Timezone: Africa/Dar_es_Salaam`}
        points={report.timeSeries}
        seriesOptions={[
          { key: 'netSales', comparisonKey: 'comparisonNetSales', label: 'Net sales', format: 'currency' },
          { key: 'collectedPayments', comparisonKey: 'comparisonCollected', label: 'Collected payments', format: 'currency' },
          { key: 'orders', comparisonKey: 'comparisonOrders', label: 'Orders', format: 'number' },
          { key: 'units', label: 'Units sold', format: 'number' },
          { key: 'aov', label: 'AOV', format: 'currency' },
        ]}
      />

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Sales by jersey category</h2>
              <p>Club, national team, retro and training apparel</p>
            </div>
            <Link href={linkWithFilters('/admin/analytics/products')} className="catalog-link" style={{ fontSize: 12 }}>
              Products →
            </Link>
          </div>
          <HorizontalBarList
            items={report.products.byCategory.map(c => ({
              id: c.category,
              label: c.category.charAt(0).toUpperCase() + c.category.slice(1),
              value: c.netSales,
              secondary: `${c.units} sold`,
            }))}
            format="currency"
          />
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Sales by order channel</h2>
              <p>Storefront checkout vs manual & WhatsApp orders</p>
            </div>
            <Link href={linkWithFilters('/admin/analytics/sales')} className="catalog-link" style={{ fontSize: 12 }}>
              Sales →
            </Link>
          </div>
          <HorizontalBarList
            items={report.byOrderSource.map(s => ({
              id: s.source,
              label: s.source,
              value: s.netSales,
              secondary: `${s.orders} order(s)`,
            }))}
            format="currency"
          />
        </section>
      </div>

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Top jerseys by net sales</h2>
              <p>Recognized net merchandise revenue</p>
            </div>
            <Link href={linkWithFilters('/admin/analytics/products')} className="catalog-link" style={{ fontSize: 12 }}>
              All products →
            </Link>
          </div>
          <HorizontalBarList
            items={report.products.rows
              .filter(r => r.netSales > 0)
              .sort((a, b) => b.netSales - a.netSales)
              .slice(0, 5)
              .map(r => ({
                id: r.productId,
                label: r.name,
                value: r.netSales,
                secondary: `${r.unitsSold} sold`,
              }))}
            format="currency"
          />
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Top football clubs & national teams</h2>
              <p>Ranked by jersey net revenue</p>
            </div>
            <Link href={linkWithFilters('/admin/analytics/teams')} className="catalog-link" style={{ fontSize: 12 }}>
              Football demand →
            </Link>
          </div>
          <HorizontalBarList
            items={[...report.football.clubs, ...report.football.nationalTeams]
              .filter(t => t.netSales > 0)
              .sort((a, b) => b.netSales - a.netSales)
              .slice(0, 5)
              .map(t => ({
                id: t.teamId,
                label: t.name,
                value: t.netSales,
                secondary: `${t.unitsSold} sold`,
              }))}
            format="currency"
            accent="red"
          />
        </section>
      </div>

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Sales by Tanzania region</h2>
              <p>Regional delivery destinations</p>
            </div>
            <Link href={linkWithFilters('/admin/analytics/geography')} className="catalog-link" style={{ fontSize: 12 }}>
              Geography →
            </Link>
          </div>
          <HorizontalBarList
            items={report.geography.byRegion.slice(0, 5).map(r => ({
              id: r.region,
              label: r.region,
              value: r.netSales,
              secondary: `${r.orders} order(s)`,
            }))}
            format="currency"
          />
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Operational snapshot</h2>
              <p>Inventory, personalization & customer mix</p>
            </div>
            <Link href="/admin/reports" className="catalog-link" style={{ fontSize: 12 }}>
              Reports centre →
            </Link>
          </div>
          <dl className="admin-inventory">
            <div>
              <dt>Available stock</dt>
              <dd>{report.inventory.hasVerifiedInventory ? `${report.inventory.totalAvailableUnits} units` : 'Unverified'}</dd>
            </div>
            <div>
              <dt>Low / out-of-stock</dt>
              <dd>{report.inventory.lowStockVariants} low · {report.inventory.outOfStockVariants} out</dd>
            </div>
            <div>
              <dt>Printing attach rate</dt>
              <dd>{report.personalization.attachRatePct.toFixed(1)}% ({formatPrice(report.personalization.revenue)})</dd>
            </div>
            <div>
              <dt>Buyers in period</dt>
              <dd>{report.customers.newInPeriod} new · {report.customers.returningInPeriod} returning</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}

/* =========================================================
   MODULE C — /admin/analytics/sales (Sales Performance)
   ========================================================= */
export function SalesAnalyticsView({ report, options, hasLiveOrders }: WorkspaceProps) {
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const totalPages = Math.max(1, Math.ceil(report.timeSeries.length / pageSize));
  const pagedRows = report.timeSeries.slice((page - 1) * pageSize, page * pageSize);

  const unitsPerOrder = (report.kpis.ordersCount.value ?? 0) > 0
    ? (report.kpis.unitsSold.value ?? 0) / (report.kpis.ordersCount.value ?? 1)
    : 0;

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Sales Performance Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Sales analytics</h1>
          <p>Recognized order revenue, merchandise discounts, returns, order volume and channel mix.</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportScope="sales"
        hasLiveOrders={hasLiveOrders}
      />

      <section className="an-kpi-grid" aria-label="Sales KPIs">
        <MetricCard label="Gross merchandise sales" metric={report.kpis.grossSales} format="currency" metricId="gross_sales" />
        <MetricCard label="Merchandise discounts" metric={report.kpis.discounts} format="currency" metricId="merchandise_discounts" invertSentiment />
        <MetricCard label="Merchandise returns" metric={report.kpis.returns} format="currency" metricId="merchandise_returns" invertSentiment />
        <MetricCard label="Net merchandise sales" metric={report.kpis.netMerchandiseSales} format="currency" metricId="net_merchandise_sales" />
        <MetricCard label="Personalization sales" metric={report.kpis.personalizationSales} format="currency" metricId="personalization_sales" />
        <MetricCard label="Delivery revenue" metric={report.kpis.deliveryRevenue} format="currency" metricId="delivery_revenue" />
        <MetricCard label="Total net sales" metric={report.kpis.netSales} format="currency" metricId="net_sales" />
        <MetricCard label="Total orders" metric={report.kpis.ordersCount} format="number" metricId="orders_count" />
        <MetricCard label="Units sold" metric={report.kpis.unitsSold} format="number" />
        <MetricCard label="Average order value" metric={report.kpis.aov} format="currency" metricId="aov" subtitle={`${unitsPerOrder.toFixed(2)} units / order`} />
      </section>

      <TimeSeriesChart
        title="Sales, orders & average order value over time"
        subtitle="Excludes cancelled and unpaid orders; historical line item prices preserved"
        points={report.timeSeries}
        seriesOptions={[
          { key: 'netSales', comparisonKey: 'comparisonNetSales', label: 'Net sales', format: 'currency' },
          { key: 'grossSales', label: 'Gross sales', format: 'currency' },
          { key: 'orders', comparisonKey: 'comparisonOrders', label: 'Orders', format: 'number' },
          { key: 'units', label: 'Units sold', format: 'number' },
          { key: 'aov', label: 'AOV', format: 'currency' },
        ]}
      />

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Sales by day of week</h2>
              <p>Tanzania local time (EAT) shopping rhythm</p>
            </div>
          </div>
          <HorizontalBarList
            items={report.byDayOfWeek.map(d => ({
              id: d.label,
              label: d.label,
              value: d.netSales,
              secondary: `${d.orders} order(s)`,
            }))}
            format="currency"
          />
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Sales by collection</h2>
              <p>Performance across storefront merchandising collections</p>
            </div>
          </div>
          <HorizontalBarList
            items={report.byCollection.slice(0, 7).map(c => ({
              id: c.collectionId,
              label: c.name,
              value: c.netSales,
              secondary: `${c.units} units`,
            }))}
            format="currency"
          />
        </section>
      </div>

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Sales breakdown by interval</h2>
            <p>Exportable period ledger reconciling gross sales, discounts, returns and net sales</p>
          </div>
          <a href={`/admin-api/reports?export=csv&reportId=daily-sales&${serializeAnalyticsFilters(report.filters)}`} className="catalog-btn no-print" style={{ height: 30, fontSize: 12 }}>
            Export sales CSV
          </a>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Period</th>
                <th style={{ textAlign: 'right' }}>Orders</th>
                <th style={{ textAlign: 'right' }}>Units sold</th>
                <th style={{ textAlign: 'right' }}>Gross sales</th>
                <th style={{ textAlign: 'right' }}>Discounts</th>
                <th style={{ textAlign: 'right' }}>Returns</th>
                <th style={{ textAlign: 'right' }}>Net sales</th>
                <th style={{ textAlign: 'right' }}>AOV</th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.map(pt => (
                <tr key={pt.key}>
                  <td><strong>{pt.startYmd === pt.endYmd ? pt.startYmd : `${pt.startYmd} – ${pt.endYmd}`}</strong></td>
                  <td style={{ textAlign: 'right' }}>{pt.orders}</td>
                  <td style={{ textAlign: 'right' }}>{pt.units}</td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(pt.grossSales)}</td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(pt.discounts)}</td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(pt.returns)}</td>
                  <td style={{ textAlign: 'right' }}><strong>{formatPrice(pt.netSales)}</strong></td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(pt.aov)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
            <span>Page {page} of {totalPages}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="catalog-btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
              <button type="button" className="catalog-btn" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

/* =========================================================
   MODULE D — /admin/analytics/finance (Financial Reporting)
   ========================================================= */
export function FinancialAnalyticsView({ report, options, hasLiveOrders }: WorkspaceProps) {
  const cogsStatus = report.kpis.cogs.status;

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Financial & Gross Profit Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Financial reporting</h1>
          <p>Order revenue recognition, historical COGS coverage, known gross profit and payment cash collections.</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportReportId="financial-summary"
        hasLiveOrders={hasLiveOrders}
      />

      <div className="an-notice">
        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Operational & management financial reporting:</strong> Order revenue is attributed by order creation timestamp; collected payments are attributed by confirmation timestamp; completed refunds are attributed by completion timestamp. Operational reports are not audited statutory accounting statements and do not estimate corporate tax or external operating overhead.
        </div>
      </div>

      {(cogsStatus === 'partial' || cogsStatus === 'unavailable') && (
        <div className="an-notice" data-tone="warn">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Historical unit cost coverage is {cogsStatus} ({report.kpis.cogs.coveragePct ?? 0}% of sold lines).</strong>{' '}
            {report.kpis.cogs.note ?? 'Missing historical unit costs are never treated as zero and never backfilled with current catalogue costs.'}{' '}
            <Link href="/admin/products" className="catalog-link">Add verified product costs →</Link>
          </div>
        </div>
      )}

      <section className="an-kpi-grid" aria-label="Financial KPIs">
        <MetricCard label="Gross sales" metric={report.kpis.grossSales} format="currency" metricId="gross_sales" />
        <MetricCard label="Discounts" metric={report.kpis.discounts} format="currency" metricId="merchandise_discounts" invertSentiment />
        <MetricCard label="Returns" metric={report.kpis.returns} format="currency" metricId="merchandise_returns" invertSentiment />
        <MetricCard label="Net sales" metric={report.kpis.netSales} format="currency" metricId="net_sales" />
        <MetricCard label="Personalization revenue" metric={report.kpis.personalizationSales} format="currency" metricId="personalization_sales" />
        <MetricCard label="Delivery revenue" metric={report.kpis.deliveryRevenue} format="currency" metricId="delivery_revenue" />
        <MetricCard label="Collected payments" metric={report.kpis.collectedPayments} format="currency" metricId="collected_payments" />
        <MetricCard label="Completed refunds" metric={report.kpis.completedRefunds} format="currency" metricId="completed_refunds" invertSentiment />
        <MetricCard label="Net collected payments" metric={report.kpis.netCollectedPayments} format="currency" metricId="net_collected_payments" />
        <MetricCard label="Recorded gateway fees" metric={report.kpis.providerFees} format="currency" invertSentiment />
        <MetricCard label="Historical COGS" metric={report.kpis.cogs} format="currency" metricId="cogs" invertSentiment />
        <MetricCard label="Known gross profit" metric={report.kpis.grossProfit} format="currency" metricId="gross_profit" />
        <MetricCard label="Gross margin (covered)" metric={report.kpis.grossMargin} format="percent" metricId="gross_margin" />
      </section>

      <TimeSeriesChart
        title="Revenue, collections, refunds & known gross profit"
        subtitle="Compare recognized order sales against confirmed payment cashflows"
        points={report.timeSeries}
        seriesOptions={[
          { key: 'netSales', comparisonKey: 'comparisonNetSales', label: 'Net sales', format: 'currency' },
          { key: 'collectedPayments', comparisonKey: 'comparisonCollected', label: 'Collected payments', format: 'currency' },
          { key: 'grossProfit', label: 'Known gross profit', format: 'currency', accent: 'red' },
          { key: 'discounts', label: 'Discounts', format: 'currency' },
          { key: 'refunds', label: 'Completed refunds', format: 'currency' },
        ]}
      />

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Financial reconciliation by period</h2>
            <p>Line-by-line summary of recognized sales, COGS, known profit and cash collections</p>
          </div>
          <a href={`/admin-api/reports?export=csv&reportId=financial-summary&${serializeAnalyticsFilters(report.filters)}`} className="catalog-btn no-print" style={{ height: 30, fontSize: 12 }}>
            Export financial CSV
          </a>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Period</th>
                <th style={{ textAlign: 'right' }}>Gross sales</th>
                <th style={{ textAlign: 'right' }}>Discounts</th>
                <th style={{ textAlign: 'right' }}>Returns</th>
                <th style={{ textAlign: 'right' }}>Net sales</th>
                <th style={{ textAlign: 'right' }}>Known COGS</th>
                <th style={{ textAlign: 'right' }}>Known gross profit</th>
                <th style={{ textAlign: 'right' }}>Collected payments</th>
                <th style={{ textAlign: 'right' }}>Completed refunds</th>
              </tr>
            </thead>
            <tbody>
              {report.timeSeries.map(pt => (
                <tr key={pt.key}>
                  <td><strong>{pt.startYmd === pt.endYmd ? pt.startYmd : `${pt.startYmd} – ${pt.endYmd}`}</strong></td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(pt.grossSales)}</td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(pt.discounts)}</td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(pt.returns)}</td>
                  <td style={{ textAlign: 'right' }}><strong>{formatPrice(pt.netSales)}</strong></td>
                  <td style={{ textAlign: 'right' }}>{pt.cogs !== null ? formatPrice(pt.cogs) : 'Cost required'}</td>
                  <td style={{ textAlign: 'right' }}>{pt.grossProfit !== null ? formatPrice(pt.grossProfit) : 'Cost required'}</td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(pt.collectedPayments)}</td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(pt.refunds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* =========================================================
   MODULE E — /admin/analytics/products (Product Analytics)
   ========================================================= */
export function ProductAnalyticsView({ report, options, hasLiveOrders }: WorkspaceProps) {
  const [sortBy, setSortBy] = useState<'netSales' | 'unitsSold' | 'grossProfit' | 'returnRate' | 'availableStock'>('netSales');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const sortedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...report.products.rows]
      .filter(r => !q || r.name.toLowerCase().includes(q) || r.teamName.toLowerCase().includes(q) || r.season.toLowerCase().includes(q))
      .sort((a, b) => {
        if (sortBy === 'grossProfit') return (b.grossProfit ?? -Infinity) - (a.grossProfit ?? -Infinity);
        return Number(b[sortBy]) - Number(a[sortBy]);
      });
  }, [report.products.rows, sortBy, search]);

  const activeProductsSold = report.products.rows.filter(r => r.unitsSold > 0).length;
  const topProd = [...report.products.rows].sort((a, b) => b.netSales - a.netSales)[0];
  const avgSellingPrice = (report.kpis.unitsSold.value ?? 0) > 0
    ? Math.round((report.kpis.netMerchandiseSales.value ?? 0) / (report.kpis.unitsSold.value ?? 1))
    : 0;
  const totalReturnedUnits = report.products.rows.reduce((s, r) => s + r.returnedUnits, 0);
  const overallReturnRate = (report.kpis.unitsSold.value ?? 0) > 0
    ? (totalReturnedUnits / (report.kpis.unitsSold.value ?? 1)) * 100
    : 0;

  const selectedProduct = selectedId ? report.products.rows.find(r => r.productId === selectedId) : null;

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Product & Jersey Merchandising Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Product analytics</h1>
          <p>Jersey-level demand, size curves, edition splits, return rates and remaining stock.</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportScope="products"
        hasLiveOrders={hasLiveOrders}
      />

      <section className="an-kpi-grid" aria-label="Product KPIs">
        <MetricCard label="Products sold in period" metric={makeMetric(activeProductsSold, null, false)} format="number" subtitle={`of ${report.products.rows.length} catalogue products`} />
        <MetricCard label="Units sold" metric={report.kpis.unitsSold} format="number" />
        <MetricCard label="Average selling price" metric={makeMetric(avgSellingPrice, null, false)} format="currency" />
        <MetricCard label="Product return rate" metric={makeMetric(overallReturnRate, null, false)} format="percent" invertSentiment subtitle={`${totalReturnedUnits} returned unit(s)`} />
        <MetricCard label="Products with zero sales" metric={makeMetric(report.products.withoutSalesCount, null, false)} format="number" subtitle="In selected period" />
        <MetricCard
          label="Top revenue product"
          metric={makeMetric(topProd && topProd.netSales > 0 ? topProd.netSales : 0, null, false)}
          format="currency"
          subtitle={topProd && topProd.netSales > 0 ? topProd.name : 'No sales in period'}
        />
      </section>

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Demand by jersey size</h2>
              <p>Units sold per size to guide replenishment ratios</p>
            </div>
          </div>
          <HorizontalBarList
            items={report.products.bySize.map(s => ({
              id: s.size,
              label: `Size ${s.size}`,
              value: s.units,
              secondary: formatPrice(s.netSales),
            }))}
            format="number"
            accent="red"
          />
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Sales by edition & brand</h2>
              <p>Fan vs Player edition and apparel manufacturer share</p>
            </div>
          </div>
          <DistributionBar
            segments={report.products.byEdition.map(e => ({ label: e.edition, value: e.netSales }))}
            format="currency"
          />
          <HorizontalBarList
            items={report.products.byBrand.map(b => ({
              id: b.brandId,
              label: b.brandName,
              value: b.netSales,
              secondary: `${b.units} units`,
            }))}
            format="currency"
          />
        </section>
      </div>

      {report.products.insights.length > 0 && (
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Merchandising & replenishment signals</h2>
              <p>Deterministic threshold alerts computed from verified sales velocity and stock</p>
            </div>
          </div>
          <ul className="an-insights-list">
            {report.products.insights.slice(0, 6).map(ins => (
              <li key={ins.id} className="an-insight-row" data-tone={ins.id.includes('low') ? 'warn' : undefined}>
                <div>
                  <strong>{ins.title}</strong>
                  <div style={{ color: 'var(--admin-secondary)', fontSize: 12, marginTop: 2 }}>{ins.detail}</div>
                </div>
                <Link href={ins.href} className="catalog-link no-print" style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                  Inspect <ArrowRight size={12} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Product ranking table</h2>
            <p>Click any jersey row to inspect size curve, personalization attach rate and cost coverage</p>
          </div>
          <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input
              type="search"
              placeholder="Filter products or teams…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="catalog-input"
              style={{ height: 32, width: 200, fontSize: 12 }}
            />
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as typeof sortBy)}
              className="catalog-select"
              style={{ height: 32, fontSize: 12 }}
            >
              <option value="netSales">Sort: Net sales</option>
              <option value="unitsSold">Sort: Units sold</option>
              <option value="grossProfit">Sort: Known gross profit</option>
              <option value="returnRate">Sort: Return rate</option>
              <option value="availableStock">Sort: Available stock</option>
            </select>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Team · Season · Edition</th>
                <th style={{ textAlign: 'right' }}>Units sold</th>
                <th style={{ textAlign: 'right' }}>Net sales</th>
                <th style={{ textAlign: 'right' }}>Known profit</th>
                <th style={{ textAlign: 'right' }}>Margin</th>
                <th style={{ textAlign: 'right' }}>Return rate</th>
                <th style={{ textAlign: 'right' }}>Print units</th>
                <th style={{ textAlign: 'right' }}>Available stock</th>
              </tr>
            </thead>
            <tbody>
              {sortedRows.map(r => (
                <tr
                  key={r.productId}
                  onClick={() => setSelectedId(r.productId)}
                  style={{ cursor: 'pointer' }}
                >
                  <td>
                    <strong style={{ textDecoration: 'underline', textDecorationColor: '#d4d4d8' }}>{r.name}</strong>
                  </td>
                  <td style={{ color: 'var(--admin-secondary)', fontSize: 12 }}>{r.teamName} · {r.season} · {r.edition}</td>
                  <td style={{ textAlign: 'right' }}>{r.unitsSold}</td>
                  <td style={{ textAlign: 'right' }}><strong>{formatPrice(r.netSales)}</strong></td>
                  <td style={{ textAlign: 'right' }}>{r.grossProfit !== null ? formatPrice(r.grossProfit) : 'Cost req.'}</td>
                  <td style={{ textAlign: 'right' }}>{r.grossMargin !== null ? `${r.grossMargin.toFixed(1)}%` : '—'}</td>
                  <td style={{ textAlign: 'right' }}>{r.returnRate.toFixed(1)}%</td>
                  <td style={{ textAlign: 'right' }}>{r.personalizationUnits}</td>
                  <td style={{ textAlign: 'right' }}>{r.availableStock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {selectedProduct && (
        <AnalyticsDrilldownDrawer
          title={selectedProduct.name}
          subtitle={`${selectedProduct.teamName} · ${selectedProduct.season} · ${selectedProduct.edition}`}
          onClose={() => setSelectedId(null)}
        >
          <div className="an-kpi-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <div className="an-kpi-card">
              <span className="an-kpi-head">Net sales</span>
              <strong className="an-kpi-value">{formatPrice(selectedProduct.netSales)}</strong>
              <span className="an-kpi-foot">{selectedProduct.unitsSold} unit(s) · ASP {formatPrice(selectedProduct.avgSellingPrice)}</span>
            </div>
            <div className="an-kpi-card">
              <span className="an-kpi-head">Known gross profit</span>
              <strong className="an-kpi-value">
                {selectedProduct.grossProfit !== null ? formatPrice(selectedProduct.grossProfit) : 'Unavailable'}
              </strong>
              <span className="an-kpi-foot">
                {selectedProduct.costCoveragePct !== null ? `${selectedProduct.costCoveragePct}% cost coverage` : 'No sales lines'}
              </span>
            </div>
          </div>

          <div className="an-card">
            <div className="an-card-head">
              <h3>Size distribution sold</h3>
            </div>
            <HorizontalBarList
              items={Object.entries(selectedProduct.sizeBreakdown)
                .sort((a, b) => b[1] - a[1])
                .map(([sz, qty]) => ({ id: sz, label: `Size ${sz}`, value: qty }))}
              format="number"
              emptyTitle="No size sales in period"
            />
          </div>

          <dl className="admin-inventory">
            <div><dt>Returned units</dt><dd>{selectedProduct.returnedUnits} ({selectedProduct.returnRate.toFixed(1)}%)</dd></div>
            <div><dt>Personalized units</dt><dd>{selectedProduct.personalizationUnits} ({formatPrice(selectedProduct.personalizationRevenue)})</dd></div>
            <div><dt>Discounted order lines</dt><dd>{selectedProduct.discountCount}</dd></div>
            <div><dt>Current available stock</dt><dd>{selectedProduct.availableStock} units</dd></div>
          </dl>

          <div style={{ display: 'flex', gap: 8 }}>
            <Link href={`/admin/products/${selectedProduct.productId}`} className="catalog-btn catalog-btn-primary">
              <Shirt size={14} /> Edit product
            </Link>
            <Link href="/admin/inventory" className="catalog-btn">
              Manage stock
            </Link>
          </div>
        </AnalyticsDrilldownDrawer>
      )}
    </div>
  );
}

/* =========================================================
   MODULE F — /admin/analytics/teams (Football Demand Intelligence)
   ========================================================= */
export function FootballAnalyticsView({ report, options, hasLiveOrders }: WorkspaceProps) {
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const allTeams = [...report.football.clubs, ...report.football.nationalTeams];
  const selectedTeam = selectedTeamId ? allTeams.find(t => t.teamId === selectedTeamId) : null;

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Football Club, National Team & League Demand Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Clubs, national teams & leagues</h1>
          <p>Jersey demand intelligence across Tanzanian Premier League, European clubs and international federations.</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportScope="teams"
        hasLiveOrders={hasLiveOrders}
      />

      <div className="an-notice">
        <Volleyball size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Purchase-derived demand:</strong> Team and league rankings reflect verified jersey purchases in recognized orders rather than unverified fan allegiance surveys (for example, gift buyers or multi-club collectors are counted under each purchased team).
        </div>
      </div>

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>League demand share</h2>
              <p>Club jersey net sales aggregated by league</p>
            </div>
          </div>
          <HorizontalBarList
            items={report.football.leagues.map(l => ({
              id: l.leagueId,
              label: `${l.name} (${l.country})`,
              value: l.netSales,
              secondary: `${l.unitsSold} units`,
            }))}
            format="currency"
            accent="red"
          />
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Kit type & season demand</h2>
              <p>Home, away, third, goalkeeper & retro editions</p>
            </div>
          </div>
          <DistributionBar
            segments={report.products.byJerseyType.map(j => ({
              label: j.jerseyType.charAt(0).toUpperCase() + j.jerseyType.slice(1),
              value: j.netSales,
            }))}
            format="currency"
          />
          <HorizontalBarList
            items={report.products.bySeason.slice(0, 5).map(s => ({
              id: s.season,
              label: `Season ${s.season}`,
              value: s.netSales,
              secondary: `${s.units} units`,
            }))}
            format="currency"
          />
        </section>
      </div>

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Club performance ranking</h2>
            <p>Click any club row for top jerseys, size breakdown and personalization demand</p>
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Club</th>
                <th>League</th>
                <th style={{ textAlign: 'right' }}>Units sold</th>
                <th style={{ textAlign: 'right' }}>Net sales</th>
                <th style={{ textAlign: 'right' }}>Revenue share</th>
                <th style={{ textAlign: 'right' }}>Unique buyers</th>
                <th style={{ textAlign: 'right' }}>Printed units</th>
                <th style={{ textAlign: 'right' }}>Available stock</th>
              </tr>
            </thead>
            <tbody>
              {report.football.clubs.map(club => (
                <tr key={club.teamId} onClick={() => setSelectedTeamId(club.teamId)} style={{ cursor: 'pointer' }}>
                  <td><strong style={{ textDecoration: 'underline', textDecorationColor: '#d4d4d8' }}>{club.name}</strong></td>
                  <td style={{ color: 'var(--admin-secondary)' }}>{club.leagueName}</td>
                  <td style={{ textAlign: 'right' }}>{club.unitsSold}</td>
                  <td style={{ textAlign: 'right' }}><strong>{formatPrice(club.netSales)}</strong></td>
                  <td style={{ textAlign: 'right' }}>{club.revenueSharePct.toFixed(1)}%</td>
                  <td style={{ textAlign: 'right' }}>{club.customersCount}</td>
                  <td style={{ textAlign: 'right' }}>{club.personalizationUnits}</td>
                  <td style={{ textAlign: 'right' }}>{club.availableStock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>National team performance</h2>
            <p>Taifa Stars and international federation jersey sales</p>
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>National team</th>
                <th>Country</th>
                <th style={{ textAlign: 'right' }}>Units sold</th>
                <th style={{ textAlign: 'right' }}>Net sales</th>
                <th style={{ textAlign: 'right' }}>Revenue share</th>
                <th style={{ textAlign: 'right' }}>Unique buyers</th>
                <th style={{ textAlign: 'right' }}>Available stock</th>
              </tr>
            </thead>
            <tbody>
              {report.football.nationalTeams.map(nt => (
                <tr key={nt.teamId} onClick={() => setSelectedTeamId(nt.teamId)} style={{ cursor: 'pointer' }}>
                  <td><strong style={{ textDecoration: 'underline', textDecorationColor: '#d4d4d8' }}>{nt.name}</strong></td>
                  <td style={{ color: 'var(--admin-secondary)' }}>{nt.country}</td>
                  <td style={{ textAlign: 'right' }}>{nt.unitsSold}</td>
                  <td style={{ textAlign: 'right' }}><strong>{formatPrice(nt.netSales)}</strong></td>
                  <td style={{ textAlign: 'right' }}>{nt.revenueSharePct.toFixed(1)}%</td>
                  <td style={{ textAlign: 'right' }}>{nt.customersCount}</td>
                  <td style={{ textAlign: 'right' }}>{nt.availableStock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {selectedTeam && (
        <AnalyticsDrilldownDrawer
          title={selectedTeam.name}
          subtitle={`${selectedTeam.type === 'national' ? 'National Team' : selectedTeam.leagueName} · ${selectedTeam.country}`}
          onClose={() => setSelectedTeamId(null)}
        >
          <div className="an-kpi-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <div className="an-kpi-card">
              <span className="an-kpi-head">Team net sales</span>
              <strong className="an-kpi-value">{formatPrice(selectedTeam.netSales)}</strong>
              <span className="an-kpi-foot">{selectedTeam.unitsSold} units · {selectedTeam.customersCount} unique buyer(s)</span>
            </div>
            <div className="an-kpi-card">
              <span className="an-kpi-head">Available stock</span>
              <strong className="an-kpi-value">{selectedTeam.availableStock} units</strong>
              <span className="an-kpi-foot">{selectedTeam.personalizationUnits} personalized unit(s)</span>
            </div>
          </div>

          <div className="an-card">
            <div className="an-card-head"><h3>Top jerseys for {selectedTeam.name}</h3></div>
            <HorizontalBarList
              items={selectedTeam.topProducts.map(p => ({
                id: p.productId,
                label: `${p.name} (${p.season})`,
                value: p.netSales,
                secondary: `${p.unitsSold} sold`,
              }))}
              format="currency"
            />
          </div>

          <div className="an-card">
            <div className="an-card-head"><h3>Sizes purchased</h3></div>
            <HorizontalBarList
              items={Object.entries(selectedTeam.sizeTotals)
                .sort((a, b) => b[1] - a[1])
                .map(([sz, qty]) => ({ id: sz, label: `Size ${sz}`, value: qty }))}
              format="number"
            />
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <Link href={`/admin/teams/${selectedTeam.teamId}`} className="catalog-btn catalog-btn-primary">
              Manage team
            </Link>
            <Link href="/admin/inventory" className="catalog-btn">
              Check stock
            </Link>
          </div>
        </AnalyticsDrilldownDrawer>
      )}
    </div>
  );
}

/* =========================================================
   MODULE G — /admin/analytics/inventory (Inventory Analytics)
   ========================================================= */
export function InventoryAnalyticsView({
  report,
  options,
  hasLiveOrders,
  slowMovingDays,
}: WorkspaceProps & { slowMovingDays: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const inv = report.inventory;

  const costValuationMetric = makeMetric(
    inv.hasVerifiedInventory && inv.costCoveredVariantCount > 0 ? inv.knownInventoryCostValue : null,
    null,
    false,
    !inv.hasVerifiedInventory || inv.costCoveredVariantCount === 0
      ? 'unavailable'
      : inv.missingCostVariantCount > 0
        ? 'partial'
        : 'complete',
    {
      missingCount: inv.missingCostVariantCount,
      note: inv.missingCostVariantCount > 0 ? `${inv.missingCostVariantCount} stocked variant(s) lack unit cost.` : undefined,
    },
  );

  function changeSlowWindow(days: number) {
    const qs = serializeAnalyticsFilters(report.filters);
    const params = new URLSearchParams(qs);
    params.set('slowDays', String(days));
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  }

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Inventory Valuation, Sell-Through & Aging Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Inventory analytics</h1>
          <p>Verified stock balances, unit-cost valuation, sell-through velocity, stock aging and slow-moving variants.</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportReportId="inventory-valuation"
        hasLiveOrders={hasLiveOrders}
        allowedDimensions={['locationId', 'category', 'teamId', 'size']}
      />

      {!inv.hasVerifiedInventory && (
        <div className="an-notice" data-tone="warn">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Inventory balances have not been initialized yet.</strong> Valuation, sell-through and aging metrics only report verified stock balances and never substitute unverified catalogue placeholders.{' '}
            <Link href="/admin/inventory" className="catalog-link">Open Inventory workspace →</Link>
          </div>
        </div>
      )}

      <section className="an-kpi-grid" aria-label="Inventory KPIs">
        <MetricCard label="Total physical stock" metric={makeMetric(inv.hasVerifiedInventory ? inv.totalPhysicalUnits : null, null, false, inv.hasVerifiedInventory ? 'complete' : 'unavailable')} format="number" />
        <MetricCard label="Available stock" metric={makeMetric(inv.hasVerifiedInventory ? inv.totalAvailableUnits : null, null, false, inv.hasVerifiedInventory ? 'complete' : 'unavailable')} format="number" />
        <MetricCard label="Reserved stock" metric={makeMetric(inv.hasVerifiedInventory ? inv.totalReservedUnits : null, null, false, inv.hasVerifiedInventory ? 'complete' : 'unavailable')} format="number" />
        <MetricCard label="Damaged / safety / quarantine" metric={makeMetric(inv.hasVerifiedInventory ? inv.totalUnavailableUnits : null, null, false, inv.hasVerifiedInventory ? 'complete' : 'unavailable')} format="number" />
        <MetricCard label="Inventory cost valuation" metric={costValuationMetric} format="currency" metricId="inventory_cost_value" />
        <MetricCard label="Low-stock variants" metric={makeMetric(inv.lowStockVariants, null, false)} format="number" invertSentiment />
        <MetricCard label="Out-of-stock variants" metric={makeMetric(inv.outOfStockVariants, null, false)} format="number" invertSentiment />
        <MetricCard label="Sell-through rate" metric={makeMetric(inv.sellThroughPct, null, false, inv.sellThroughPct !== null ? 'complete' : 'unavailable')} format="percent" metricId="sell_through_rate" />
        <MetricCard
          label="Inventory turnover"
          metric={makeMetric(inv.inventoryTurnover, null, false, inv.inventoryTurnover !== null ? 'complete' : 'unavailable')}
          format="ratio"
          subtitle="Requires full COGS & cost valuation"
        />
      </section>

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Stock aging by recorded receipt date</h2>
              <p>Variants without recorded receipt timestamps are classified honestly as Unrecorded</p>
            </div>
          </div>
          <DistributionBar
            segments={[
              { label: '0–30 days', value: inv.agingBuckets['0-30d'] },
              { label: '31–60 days', value: inv.agingBuckets['31-60d'] },
              { label: '61–90 days', value: inv.agingBuckets['61-90d'] },
              { label: '90+ days', value: inv.agingBuckets['90d+'] },
              { label: 'Receipt unrecorded', value: inv.agingBuckets.unrecorded },
            ]}
            format="number"
          />
          <dl className="admin-inventory">
            <div><dt>Stock received in period</dt><dd>{inv.movementsReceivedInPeriod} units</dd></div>
            <div><dt>Stock fulfilled in period</dt><dd>{inv.movementsFulfilledInPeriod} units</dd></div>
          </dl>
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Stock & known cost valuation by location</h2>
              <p>Warehouse and retail store distribution</p>
            </div>
            <Link href="/admin/inventory/locations" className="catalog-link no-print" style={{ fontSize: 12 }}>
              Locations →
            </Link>
          </div>
          <HorizontalBarList
            items={inv.byLocation.map(l => ({
              id: l.locationId,
              label: l.name,
              value: l.available,
              secondary: l.knownCostValue > 0 ? formatPrice(l.knownCostValue) : `${l.onHand} on hand`,
            }))}
            format="number"
          />
        </section>
      </div>

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Slow-moving stocked variants ({slowMovingDays}-day window)</h2>
            <p>Available variants with zero sales in the last {slowMovingDays} days (excludes stock received within the last 14 days)</p>
          </div>
          <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label className="an-control-field">
              <span>Window</span>
              <select value={slowMovingDays} onChange={e => changeSlowWindow(Number(e.target.value))}>
                <option value={15}>15 days</option>
                <option value={30}>30 days</option>
                <option value={60}>60 days</option>
                <option value={90}>90 days</option>
              </select>
            </label>
            <Link href="/admin/inventory/adjustments/new" className="catalog-btn" style={{ height: 32, fontSize: 12 }}>
              Receive / adjust stock
            </Link>
          </div>
        </div>

        {inv.slowMovingVariants.length === 0 ? (
          <div className="an-empty">
            <strong><CheckCircle2 size={15} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} /> No slow-moving variants flagged</strong>
            <span>All verified available variants either sold within the {slowMovingDays}-day window or arrived within the 14-day receipt grace window.</span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="catalog-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Size</th>
                  <th>SKU</th>
                  <th style={{ textAlign: 'right' }}>Available units</th>
                  <th style={{ textAlign: 'right' }}>Units sold ({slowMovingDays}d)</th>
                  <th className="no-print" style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {inv.slowMovingVariants.slice(0, 25).map(v => (
                  <tr key={v.variantId}>
                    <td><strong>{v.productName}</strong></td>
                    <td>{v.size}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: 11.5 }}>{v.sku}</td>
                    <td style={{ textAlign: 'right' }}>{v.available}</td>
                    <td style={{ textAlign: 'right' }}>{v.unitsSoldInWindow}</td>
                    <td className="no-print" style={{ textAlign: 'right' }}>
                      <Link href="/admin/discounts/new" className="catalog-link" style={{ fontSize: 12 }}>Create promo →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
