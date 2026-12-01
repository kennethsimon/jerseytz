'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Copy,
  Download,
  FileChartColumn,
  Info,
  Lock,
  MapPin,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatPrice } from '../../lib/commerce';
import type { DataQualityIssue, FullAnalyticsReport } from '../../lib/analytics/engine';
import {
  ANALYTICS_TIMEZONE,
  dateRangePresets,
  makeMetric,
  METRIC_REGISTRY,
  serializeAnalyticsFilters,
  type DateRangePreset,
} from '../../lib/analytics/metrics';
import { CONVERSION_FUNNEL_STEPS, EVENT_TAXONOMY } from '../../lib/analytics/posthog';
import {
  CUSTOM_SOURCE_SCHEMA,
  customDataSources,
  PREDEFINED_REPORTS,
  reportCategories,
  type CustomDataSource,
  type CustomReportConfig,
  type GeneratedReportResult,
  type ReportsState,
} from '../../lib/analytics/reports';
import {
  AnalyticsControlsBar,
  AnalyticsSubnav,
  CohortHeatmap,
  DistributionBar,
  HorizontalBarList,
  MetricCard,
  PrintReportHeader,
  ReportsSubnav,
  TimeSeriesChart,
  type FilterOptionSet,
} from './AnalyticsShared';

type WorkspaceProps = {
  report: FullAnalyticsReport;
  options: FilterOptionSet;
  hasLiveOrders: boolean;
};

/* =========================================================
   MODULE H — /admin/analytics/customers (Customer Analytics)
   ========================================================= */
export function CustomerAnalyticsView({ report, options, hasLiveOrders }: WorkspaceProps) {
  const cust = report.customers;
  const cohortsFormatted = cust.cohorts.map(c => ({
    cohortMonth: c.cohortMonth,
    size: c.size,
    m0Pct: c.size > 0 ? (c.activeByOffset[0] / c.size) * 100 : 0,
    m1Pct: c.size > 0 ? (c.activeByOffset[1] / c.size) * 100 : 0,
    m2Pct: c.size > 0 ? (c.activeByOffset[2] / c.size) * 100 : 0,
    m3Pct: c.size > 0 ? (c.activeByOffset[3] / c.size) * 100 : 0,
  }));

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Customer Acquisition, Retention & Spending Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Customer analytics</h1>
          <p>Observed customer acquisition, repeat purchasing, monthly retention cohorts and segment reach.</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportReportId="customer-spending"
        hasLiveOrders={hasLiveOrders}
        allowedDimensions={['segmentId', 'region', 'source']}
      />

      <div className="an-notice">
        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Observed historical spend only:</strong> JerseyTZ reports verified historical net customer spend and never extrapolates predictive lifetime value (LTV). Individual customer rankings require <code>customers:analytics</code> staff permission.
        </div>
      </div>

      <section className="an-kpi-grid" aria-label="Customer KPIs">
        <MetricCard label="Customer profiles" metric={makeMetric(cust.totalProfiles, null, false)} format="number" />
        <MetricCard label="Purchasing customers" metric={report.kpis.purchasingCustomers} format="number" />
        <MetricCard label="New buyers in period" metric={makeMetric(cust.newInPeriod, null, false)} format="number" />
        <MetricCard label="Returning buyers in period" metric={makeMetric(cust.returningInPeriod, null, false)} format="number" />
        <MetricCard label="Returning customer rate" metric={report.kpis.returningCustomerRate} format="percent" metricId="returning_customer_rate" />
        <MetricCard label="All-time repeat rate" metric={makeMetric(cust.repeatPurchaseRateAllTime, null, false)} format="percent" />
        <MetricCard label="Avg observed customer spend" metric={makeMetric(cust.avgCustomerSpend, null, false)} format="currency" />
        <MetricCard label="Avg orders per buyer" metric={makeMetric(cust.avgOrdersPerCustomer, null, false)} format="number" />
      </section>

      <TimeSeriesChart
        title="New vs returning purchasing customers"
        subtitle="Buyers grouped by verified account ID or normalized phone number"
        points={report.timeSeries}
        seriesOptions={[
          { key: 'newCustomers', label: 'New buyers', format: 'number' },
          { key: 'returningCustomers', label: 'Returning buyers', format: 'number', accent: 'red' },
        ]}
      />

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Monthly customer retention cohorts</h2>
              <p>Percentage of first-time buyers returning in months M+1 through M+3</p>
            </div>
          </div>
          <CohortHeatmap cohorts={cohortsFormatted} />
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Saved customer segments</h2>
              <p>Active membership evaluated against live order history</p>
            </div>
            <Link href="/admin/customers/segments" className="catalog-link no-print" style={{ fontSize: 12 }}>
              Segments →
            </Link>
          </div>
          <HorizontalBarList
            items={cust.segments.map(s => ({
              id: s.id,
              label: s.name,
              value: s.memberCount,
            }))}
            format="number"
            emptyTitle="No custom segments saved yet"
          />
        </section>
      </div>

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Top customers by observed net spend</h2>
            <p>Sensitive report (restricted to authorized staff with customer analytics access)</p>
          </div>
          <a href={`/admin-api/reports?export=csv&reportId=customer-spending&${serializeAnalyticsFilters(report.filters)}`} className="catalog-btn no-print" style={{ height: 30, fontSize: 12 }}>
            <Lock size={12} /> Export spending CSV
          </a>
        </div>
        {cust.topCustomers.length === 0 ? (
          <div className="an-empty">
            <strong>No purchasing customers recorded yet</strong>
            <span>Customer spending rankings appear once recognized orders exist.</span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="catalog-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Acquisition channel</th>
                  <th style={{ textAlign: 'right' }}>Orders</th>
                  <th style={{ textAlign: 'right' }}>Observed net spend</th>
                  <th style={{ textAlign: 'right' }}>AOV</th>
                  <th>First purchase</th>
                  <th>Most recent</th>
                </tr>
              </thead>
              <tbody>
                {cust.topCustomers.slice(0, 20).map(c => (
                  <tr key={c.key}>
                    <td>
                      {c.customerId ? (
                        <Link href={`/admin/customers/${c.customerId}`} className="catalog-link">
                          <strong>{c.name || 'Customer'}</strong>
                        </Link>
                      ) : (
                        <strong>{c.name || 'Guest customer'}</strong>
                      )}
                    </td>
                    <td style={{ color: 'var(--admin-secondary)' }}>{c.source}</td>
                    <td style={{ textAlign: 'right' }}>{c.orders}</td>
                    <td style={{ textAlign: 'right' }}><strong>{formatPrice(c.netSpend)}</strong></td>
                    <td style={{ textAlign: 'right' }}>{formatPrice(c.orders > 0 ? Math.round(c.netSpend / c.orders) : 0)}</td>
                    <td>{c.firstOrderAt.slice(0, 10)}</td>
                    <td>{c.lastOrderAt.slice(0, 10)}</td>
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

/* =========================================================
   MODULE I — /admin/analytics/geography (Tanzania Geography)
   ========================================================= */
export function GeographyAnalyticsView({ report, options, hasLiveOrders }: WorkspaceProps) {
  const [selectedRegion, setSelectedRegion] = useState<string>('');
  const geo = report.geography;
  const maxRegSales = Math.max(1, ...geo.byRegion.map(r => r.netSales));

  const filteredDistricts = selectedRegion
    ? geo.byDistrict.filter(d => d.region === selectedRegion)
    : geo.byDistrict;

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Tanzania Regional & District Demand Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Geographic analytics</h1>
          <p>Regional and district jersey demand across Tanzania (aggregated strictly at region/district level; zero street-address exposure).</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportScope="geography"
        hasLiveOrders={hasLiveOrders}
        allowedDimensions={['region', 'category', 'teamId', 'deliveryMethod']}
      />

      <section className="an-kpi-grid" aria-label="Geographic KPIs">
        <MetricCard label="Regions with orders" metric={makeMetric(geo.regionsCount, null, false)} format="number" />
        <MetricCard
          label="Top region by sales"
          metric={makeMetric(geo.byRegion[0]?.netSales ?? 0, null, false)}
          format="currency"
          subtitle={geo.topRegion ?? 'No orders in period'}
        />
        <MetricCard label="Delivered regional orders" metric={makeMetric(geo.deliveredOrders, null, false)} format="number" />
        <MetricCard label="Average delivery fee" metric={makeMetric(geo.avgDeliveryCharge, null, false)} format="currency" />
      </section>

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Tanzania regional demand matrix</h2>
            <p>Click a region tile to filter district-level breakdown below</p>
          </div>
          {selectedRegion && (
            <button type="button" className="catalog-btn no-print" onClick={() => setSelectedRegion('')}>
              Show all regions ({selectedRegion} selected)
            </button>
          )}
        </div>

        {geo.byRegion.length === 0 ? (
          <div className="an-empty">
            <strong>No regional order destinations in period</strong>
            <span>Regional intensity tiles populate automatically from verified order delivery regions across Tanzania.</span>
          </div>
        ) : (
          <div className="an-region-grid">
            {geo.byRegion.map(reg => {
              const intensity = Math.min(0.18, 0.03 + (reg.netSales / maxRegSales) * 0.16);
              const isSel = selectedRegion === reg.region;
              return (
                <button
                  key={reg.region}
                  type="button"
                  className="an-region-tile"
                  data-selected={isSel ? 'true' : undefined}
                  style={{ background: `rgba(220, 38, 38, ${intensity.toFixed(2)})` }}
                  onClick={() => setSelectedRegion(isSel ? '' : reg.region)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                    <strong style={{ fontSize: 13 }}>{reg.region}</strong>
                    <MapPin size={13} color="#dc2626" />
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                    {formatPrice(reg.netSales)}
                  </div>
                  <small style={{ color: 'var(--admin-secondary)', fontSize: 11.5 }}>
                    {reg.orders} order(s) · {reg.units} unit(s)
                  </small>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Regional breakdown table</h2>
              <p>Sales, AOV, delivery charges and completion rate</p>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="catalog-table">
              <thead>
                <tr>
                  <th>Region</th>
                  <th style={{ textAlign: 'right' }}>Orders</th>
                  <th style={{ textAlign: 'right' }}>Units</th>
                  <th style={{ textAlign: 'right' }}>Net sales</th>
                  <th style={{ textAlign: 'right' }}>AOV</th>
                  <th style={{ textAlign: 'right' }}>Delivery fees</th>
                  <th style={{ textAlign: 'right' }}>Delivered %</th>
                </tr>
              </thead>
              <tbody>
                {geo.byRegion.map(r => (
                  <tr key={r.region}>
                    <td><strong>{r.region}</strong></td>
                    <td style={{ textAlign: 'right' }}>{r.orders}</td>
                    <td style={{ textAlign: 'right' }}>{r.units}</td>
                    <td style={{ textAlign: 'right' }}><strong>{formatPrice(r.netSales)}</strong></td>
                    <td style={{ textAlign: 'right' }}>{formatPrice(r.aov)}</td>
                    <td style={{ textAlign: 'right' }}>{formatPrice(r.deliveryFees)}</td>
                    <td style={{ textAlign: 'right' }}>{r.completionRate.toFixed(0)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>District breakdown{selectedRegion ? ` · ${selectedRegion}` : ''}</h2>
              <p>District-level volume where captured at checkout</p>
            </div>
          </div>
          <HorizontalBarList
            items={filteredDistricts.slice(0, 12).map(d => ({
              id: `${d.region}-${d.district}`,
              label: `${d.district} (${d.region})`,
              value: d.netSales,
              secondary: `${d.orders} order(s)`,
            }))}
            format="currency"
            emptyTitle="No district records in selection"
          />
        </section>
      </div>
    </div>
  );
}

/* =========================================================
   MODULE J — /admin/analytics/personalization (Jersey Printing)
   ========================================================= */
export function PersonalizationAnalyticsView({ report, options, hasLiveOrders }: WorkspaceProps) {
  const pers = report.personalization;

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Jersey Personalization & Printing Operations Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Personalization analytics</h1>
          <p>Custom & player printing attach rates, production turnaround, quality control and popular shirt numbers.</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportReportId="personalization-revenue"
        hasLiveOrders={hasLiveOrders}
      />

      <div className="an-notice">
        <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Customer privacy protection:</strong> Custom personal back-of-shirt names are excluded from aggregate analytics and exports. Only non-identifying jersey numbers (e.g. <code>#10</code>, <code>#7</code>) and product/club attach rates are aggregated here.
        </div>
      </div>

      <section className="an-kpi-grid" aria-label="Personalization KPIs">
        <MetricCard label="Personalized jerseys sold" metric={makeMetric(pers.personalizedUnitsSold, null, false)} format="number" subtitle={`of ${pers.eligibleUnitsSold} eligible units`} />
        <MetricCard label="Personalization attach rate" metric={makeMetric(pers.attachRatePct, null, false)} format="percent" />
        <MetricCard label="Personalization revenue" metric={report.kpis.personalizationSales} format="currency" metricId="personalization_sales" />
        <MetricCard label="Completed print jobs" metric={makeMetric(pers.completedJobsCount, null, false)} format="number" />
        <MetricCard label="Active / pending queue" metric={makeMetric(pers.pendingJobsCount, null, false)} format="number" invertSentiment />
        <MetricCard
          label="Avg print production time"
          metric={makeMetric(pers.avgProductionHours, null, false, pers.avgProductionHours !== null ? 'complete' : 'not-applicable')}
          format="hours"
          subtitle="Start to completion"
        />
        <MetricCard label="Rework rate" metric={makeMetric(pers.reworkRatePct, null, false)} format="percent" invertSentiment />
        <MetricCard
          label="First-time QC pass rate"
          metric={makeMetric(pers.qcPassRatePct, null, false, pers.qcPassRatePct !== null ? 'complete' : 'not-applicable')}
          format="percent"
        />
      </section>

      <TimeSeriesChart
        title="Personalization revenue over time"
        subtitle="Printing fees recognized on paid jersey orders"
        points={report.timeSeries}
        seriesOptions={[
          { key: 'personalizationRevenue', label: 'Printing revenue', format: 'currency', accent: 'red' },
          { key: 'units', label: 'Total units sold', format: 'number' },
        ]}
      />

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Popular jersey numbers</h2>
              <p>Top shirt numbers printed across verified personalization jobs</p>
            </div>
            <Link href="/admin/personalization" className="catalog-link no-print" style={{ fontSize: 12 }}>
              Print queue →
            </Link>
          </div>
          <HorizontalBarList
            items={pers.popularNumbers.map(n => ({
              id: n.jerseyNumber,
              label: `Number ${n.jerseyNumber}`,
              value: n.count,
            }))}
            format="number"
            accent="red"
            emptyTitle="No jersey numbers printed yet"
          />
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Top personalized jerseys</h2>
              <p>Products generating the highest printing volume</p>
            </div>
          </div>
          <HorizontalBarList
            items={report.products.rows
              .filter(r => r.personalizationUnits > 0)
              .sort((a, b) => b.personalizationRevenue - a.personalizationRevenue)
              .slice(0, 8)
              .map(r => ({
                id: r.productId,
                label: r.name,
                value: r.personalizationRevenue,
                secondary: `${r.personalizationUnits} printed`,
              }))}
            format="currency"
            emptyTitle="No personalized jersey orders in period"
          />
        </section>
      </div>
    </div>
  );
}

/* =========================================================
   MODULE K — /admin/analytics/marketing (Marketing & Discounts)
   ========================================================= */
export function MarketingAnalyticsView({ report, options, hasLiveOrders }: WorkspaceProps) {
  const mkt = report.marketing;
  const totalRedemptions = mkt.discounts.reduce((s, d) => s + d.redemptions, 0);

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Marketing, Discounts & Flash Sale Performance Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Marketing & discount analytics</h1>
          <p>Verified promo code redemptions, campaign discount attribution, flash-sale window demand and subscriber growth.</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportReportId="discount-performance"
        hasLiveOrders={hasLiveOrders}
      />

      <div className="an-notice">
        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Strict attribution boundary:</strong> Campaign attributed orders count orders that redeemed the campaign’s linked discount. Flash-sale window sales report eligible product sales during the active schedule window separately from promo-attributed discounts. External ad spend, ROAS, CAC, clicks and impressions are not displayed without a verified ad-platform integration.
        </div>
      </div>

      <section className="an-kpi-grid" aria-label="Marketing KPIs">
        <MetricCard label="Total discounts granted" metric={report.kpis.discounts} format="currency" metricId="merchandise_discounts" />
        <MetricCard label="Discount redemptions" metric={makeMetric(totalRedemptions, null, false)} format="number" />
        <MetricCard label="Active newsletter subscribers" metric={makeMetric(mkt.activeSubscribers, null, false)} format="number" />
        <MetricCard label="New subscribers in period" metric={makeMetric(mkt.newSubscribersInPeriod, null, false)} format="number" />
      </section>

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Discount & promo code performance</h2>
            <p>Verified redemptions, total discount granted, associated net sales and AOV</p>
          </div>
          <Link href="/admin/discounts" className="catalog-link no-print" style={{ fontSize: 12 }}>
            Manage discounts →
          </Link>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Promotion</th>
                <th>Code</th>
                <th>Type</th>
                <th style={{ textAlign: 'right' }}>Redemptions</th>
                <th style={{ textAlign: 'right' }}>Discount value</th>
                <th style={{ textAlign: 'right' }}>Associated net sales</th>
                <th style={{ textAlign: 'right' }}>Discounted order AOV</th>
              </tr>
            </thead>
            <tbody>
              {mkt.discounts.map(d => (
                <tr key={d.id}>
                  <td><Link href={`/admin/discounts/${d.id}`} className="catalog-link"><strong>{d.name}</strong></Link></td>
                  <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{d.code}</td>
                  <td>{d.type}</td>
                  <td style={{ textAlign: 'right' }}>{d.redemptions}</td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(d.discountValue)}</td>
                  <td style={{ textAlign: 'right' }}><strong>{formatPrice(d.netSales)}</strong></td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(d.aov)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Campaign attribution</h2>
              <p>Orders redeeming each campaign’s linked promotion</p>
            </div>
            <Link href="/admin/marketing/campaigns" className="catalog-link no-print" style={{ fontSize: 12 }}>
              Campaigns →
            </Link>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="catalog-table">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Orders (period)</th>
                  <th style={{ textAlign: 'right' }}>Attributed sales</th>
                </tr>
              </thead>
              <tbody>
                {mkt.campaigns.map(c => (
                  <tr key={c.id}>
                    <td><Link href={`/admin/marketing/campaigns/${c.id}`} className="catalog-link"><strong>{c.name}</strong></Link></td>
                    <td>{c.status}</td>
                    <td style={{ textAlign: 'right' }}>{c.attributedOrders}</td>
                    <td style={{ textAlign: 'right' }}><strong>{formatPrice(c.attributedNetSales)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Flash sale window performance</h2>
              <p>Eligible jersey sales during each flash sale’s scheduled window</p>
            </div>
            <Link href="/admin/marketing/flash-sales" className="catalog-link no-print" style={{ fontSize: 12 }}>
              Flash sales →
            </Link>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="catalog-table">
              <thead>
                <tr>
                  <th>Flash sale</th>
                  <th style={{ textAlign: 'right' }}>Units in window</th>
                  <th style={{ textAlign: 'right' }}>Window sales</th>
                  <th style={{ textAlign: 'right' }}>Promo discount</th>
                </tr>
              </thead>
              <tbody>
                {mkt.flashSales.map(fs => (
                  <tr key={fs.id}>
                    <td><strong>{fs.name}</strong></td>
                    <td style={{ textAlign: 'right' }}>{fs.unitsSoldDuringWindow}</td>
                    <td style={{ textAlign: 'right' }}><strong>{formatPrice(fs.windowSales)}</strong></td>
                    <td style={{ textAlign: 'right' }}>{formatPrice(fs.attributedDiscountVal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

/* =========================================================
   MODULE L — /admin/analytics/payments (Payment & Refunds)
   ========================================================= */
export function PaymentAnalyticsView({ report, options, hasLiveOrders }: WorkspaceProps) {
  const pay = report.payments;

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Payment Operations, Gateway Fees & Reconciliation Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Payment & refund analytics</h1>
          <p>Mobile money & card attempt conversion, confirmed collections, completed refunds and reconciliation queue.</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportReportId="payment-reconciliation"
        hasLiveOrders={hasLiveOrders}
        allowedDimensions={['paymentMethod', 'region', 'source']}
      />

      <section className="an-kpi-grid" aria-label="Payment KPIs">
        <MetricCard label="Payment attempts" metric={makeMetric(pay.totalAttempts, null, false)} format="number" />
        <MetricCard label="Successful transactions" metric={makeMetric(pay.successfulCount, null, false)} format="number" />
        <MetricCard label="Pending / under review" metric={makeMetric(pay.pendingCount, null, false)} format="number" invertSentiment />
        <MetricCard label="Failed / expired attempts" metric={makeMetric(pay.failedCount, null, false)} format="number" invertSentiment />
        <MetricCard
          label="Attempt success rate"
          metric={makeMetric(pay.attemptSuccessRate, null, false, pay.attemptSuccessRate !== null ? 'complete' : 'not-applicable')}
          format="percent"
          subtitle="Confirmed attempts ÷ total attempts"
        />
        <MetricCard label="Collected payments" metric={report.kpis.collectedPayments} format="currency" metricId="collected_payments" />
        <MetricCard label="Completed refunds" metric={report.kpis.completedRefunds} format="currency" metricId="completed_refunds" invertSentiment />
        <MetricCard label="Net collected payments" metric={report.kpis.netCollectedPayments} format="currency" metricId="net_collected_payments" />
        <MetricCard label="Recorded provider fees" metric={report.kpis.providerFees} format="currency" invertSentiment />
      </section>

      <TimeSeriesChart
        title="Confirmed collections vs completed refunds"
        subtitle="Attributed by transaction confirmation and refund completion timestamps"
        points={report.timeSeries}
        seriesOptions={[
          { key: 'collectedPayments', comparisonKey: 'comparisonCollected', label: 'Collected payments', format: 'currency' },
          { key: 'refunds', label: 'Completed refunds', format: 'currency', accent: 'red' },
        ]}
      />

      <div className="an-grid-main-side">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Payment method performance</h2>
              <p>M-Pesa, Airtel Money, Mixx by Yas, HaloPesa, cards & manual bank/cash</p>
            </div>
          </div>
          {pay.methodsTable.length === 0 ? (
            <div className="an-empty">
              <strong>No payment attempts in period</strong>
              <span>Method attempt conversion and collection totals appear once transactions are recorded.</span>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="catalog-table">
                <thead>
                  <tr>
                    <th>Method</th>
                    <th style={{ textAlign: 'right' }}>Attempts</th>
                    <th style={{ textAlign: 'right' }}>Successful</th>
                    <th style={{ textAlign: 'right' }}>Failed</th>
                    <th style={{ textAlign: 'right' }}>Success %</th>
                    <th style={{ textAlign: 'right' }}>Collected</th>
                    <th style={{ textAlign: 'right' }}>Refunded</th>
                    <th style={{ textAlign: 'right' }}>Known fees</th>
                  </tr>
                </thead>
                <tbody>
                  {pay.methodsTable.map(m => (
                    <tr key={m.method}>
                      <td><strong>{m.method}</strong></td>
                      <td style={{ textAlign: 'right' }}>{m.attempts}</td>
                      <td style={{ textAlign: 'right' }}>{m.successful}</td>
                      <td style={{ textAlign: 'right' }}>{m.failed}</td>
                      <td style={{ textAlign: 'right' }}>{m.attemptSuccessRate.toFixed(1)}%</td>
                      <td style={{ textAlign: 'right' }}><strong>{formatPrice(m.collectedAmount)}</strong></td>
                      <td style={{ textAlign: 'right' }}>{formatPrice(m.refundAmount)}</td>
                      <td style={{ textAlign: 'right' }}>{formatPrice(m.knownFees)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Reconciliation health</h2>
              <p>Actionable ledger verification items</p>
            </div>
            <Link href="/admin/payments/reconciliation" className="catalog-link no-print" style={{ fontSize: 12 }}>
              Reconcile →
            </Link>
          </div>
          <ul className="an-insights-list">
            <li className="an-insight-row" data-tone={pay.unreconciledCount > 0 ? 'warn' : 'positive'}>
              <div>
                <strong>Unreconciled transactions</strong>
                <div style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>{pay.unreconciledCount} transaction(s) awaiting settlement verification</div>
              </div>
              <strong>{pay.unreconciledCount}</strong>
            </li>
            <li className="an-insight-row" data-tone={pay.discrepancyCount > 0 ? 'warn' : undefined}>
              <div>
                <strong>Amount / status discrepancies</strong>
                <div style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>Mismatched gateway vs order totals</div>
              </div>
              <strong>{pay.discrepancyCount}</strong>
            </li>
            <li className="an-insight-row" data-tone={pay.duplicateCount > 0 ? 'warn' : undefined}>
              <div>
                <strong>Flagged duplicate attempts</strong>
                <div style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>Potential double mobile-money callbacks</div>
              </div>
              <strong>{pay.duplicateCount}</strong>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}

/* =========================================================
   MODULE M — /admin/analytics/delivery (Delivery & Logistics)
   ========================================================= */
export function DeliveryAnalyticsView({ report, options, hasLiveOrders }: WorkspaceProps) {
  const del = report.delivery;

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Delivery, Dispatch & Courier Performance Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Delivery & logistics analytics</h1>
          <p>Dar es Salaam rider dispatch, upcountry bus/courier completion rates, preparation speed and transit duration.</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />
      <AnalyticsControlsBar
        filters={report.filters}
        options={options}
        generatedAt={report.generatedAt}
        exportReportId="delivery-performance"
        hasLiveOrders={hasLiveOrders}
        allowedDimensions={['region', 'deliveryMethod']}
      />

      <section className="an-kpi-grid" aria-label="Delivery KPIs">
        <MetricCard label="Shipments created" metric={makeMetric(del.totalShipments, null, false)} format="number" />
        <MetricCard label="Delivered shipments" metric={makeMetric(del.deliveredCount, null, false)} format="number" />
        <MetricCard label="Active / in-transit" metric={makeMetric(del.activeCount, null, false)} format="number" />
        <MetricCard label="Delivery exceptions" metric={makeMetric(del.exceptionCount, null, false)} format="number" invertSentiment />
        <MetricCard label="Delivery completion rate" metric={makeMetric(del.completionRate, null, false)} format="percent" />
        <MetricCard
          label="Avg dispatch prep time"
          metric={makeMetric(del.avgPrepHours, null, false, del.avgPrepHours !== null ? 'complete' : 'not-applicable')}
          format="hours"
          subtitle="Order placed → dispatched"
        />
        <MetricCard
          label="Avg transit time"
          metric={makeMetric(del.avgTransitHours, null, false, del.avgTransitHours !== null ? 'complete' : 'not-applicable')}
          format="hours"
          subtitle="Dispatched → delivered"
        />
        <MetricCard
          label="On-time delivery rate"
          metric={makeMetric(del.onTimeRate, null, false, del.onTimeRate !== null ? 'complete' : 'unavailable')}
          format="percent"
          subtitle={del.promisedSampleSize > 0 ? `${del.promisedSampleSize} promised date(s)` : 'Requires ISO promised dates'}
        />
      </section>

      <TimeSeriesChart
        title="Shipments created over time"
        subtitle="Dispatch volume across Dar es Salaam & regional Tanzania zones"
        points={report.timeSeries}
        seriesOptions={[
          { key: 'shipments', label: 'Shipments', format: 'number' },
          { key: 'orders', label: 'Recognized orders', format: 'number' },
        ]}
      />

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Courier & rider provider performance</h2>
            <p>Shipment volume, completion rate, recorded transit duration and delivery charges</p>
          </div>
          <Link href="/admin/delivery/shipments" className="catalog-link no-print" style={{ fontSize: 12 }}>
            Shipments →
          </Link>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Provider</th>
                <th>Type</th>
                <th style={{ textAlign: 'right' }}>Shipments</th>
                <th style={{ textAlign: 'right' }}>Delivered</th>
                <th style={{ textAlign: 'right' }}>Failed / returned</th>
                <th style={{ textAlign: 'right' }}>Completion %</th>
                <th style={{ textAlign: 'right' }}>Avg transit</th>
                <th style={{ textAlign: 'right' }}>Delivery fees</th>
              </tr>
            </thead>
            <tbody>
              {del.providers.map(p => (
                <tr key={p.providerId}>
                  <td><strong>{p.name}</strong></td>
                  <td style={{ color: 'var(--admin-secondary)' }}>{p.type}</td>
                  <td style={{ textAlign: 'right' }}>{p.shipments}</td>
                  <td style={{ textAlign: 'right' }}>{p.delivered}</td>
                  <td style={{ textAlign: 'right' }}>{p.failed}</td>
                  <td style={{ textAlign: 'right' }}>{p.completionRate.toFixed(1)}%</td>
                  <td style={{ textAlign: 'right' }}>{p.avgTransitHours !== null ? `${p.avgTransitHours.toFixed(1)}h` : '—'}</td>
                  <td style={{ textAlign: 'right' }}>{formatPrice(p.recordedDeliveryFees)}</td>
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
   MODULE N — /admin/analytics/storefront (PostHog & Data Quality)
   ========================================================= */
export function StorefrontAnalyticsView({
  report,
  posthogStatus,
}: {
  report: FullAnalyticsReport;
  posthogStatus: { configured: boolean; host: string | null; sessionReplayEnabled: boolean };
}) {
  return (
    <div className="an-workspace">
      <PrintReportHeader
        title="Storefront Behavioural Analytics & Data Quality Report"
        periodLabel={`${report.window.startYmd} to ${report.window.endYmd}`}
        generatedAt={report.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <h1>Storefront & behavioural analytics</h1>
          <p>PostHog conversion funnel instrumentation, privacy-safe event taxonomy and repository data quality audit.</p>
        </div>
      </header>

      <AnalyticsSubnav filters={report.filters} />

      <div className="an-notice" data-tone={posthogStatus.configured ? undefined : 'warn'}>
        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          {posthogStatus.configured ? (
            <>
              <strong>PostHog behavioural tracking is connected ({posthogStatus.host}).</strong> Storefront events are sanitized client-side before emission; financial revenue and orders remain sourced exclusively from verified JerseyTZ backend records.
            </>
          ) : (
            <>
              <strong>PostHog behavioural analytics is currently unconfigured in this environment.</strong> JerseyTZ never fabricates visitor counts, bounce rates or funnel conversion percentages when behavioural credentials are absent. Set <code>NEXT_PUBLIC_POSTHOG_KEY</code> and <code>NEXT_PUBLIC_POSTHOG_HOST</code> in <code>.env.local</code> to activate live behavioural event capture.
            </>
          )}
        </div>
      </div>

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>6-step storefront conversion funnel</h2>
              <p>Instrumented event pipeline with server-verified final payment step</p>
            </div>
          </div>
          <ul className="an-insights-list">
            {CONVERSION_FUNNEL_STEPS.map(step => (
              <li key={step.step} className="an-insight-row">
                <div>
                  <strong>Step {step.step}: {step.label}</strong>
                  <div style={{ fontSize: 11.5, fontFamily: 'monospace', color: 'var(--admin-secondary)' }}>{step.event}</div>
                </div>
                <span style={{ fontSize: 12, color: 'var(--admin-secondary)', fontWeight: 600 }}>
                  {step.event === 'order_payment_confirmed'
                    ? `${report.kpis.ordersCount.value ?? 0} verified orders`
                    : posthogStatus.configured
                      ? 'Query via PostHog Insights'
                      : 'Awaiting PostHog key'}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Data quality & completeness audit</h2>
              <p>Operational records affecting analytical coverage</p>
            </div>
          </div>
          {report.dataQuality.length === 0 ? (
            <div className="an-empty">
              <strong>100% data quality checks passing</strong>
              <span>All catalogue costs, SKUs, inventory balances and reconciliations are complete.</span>
            </div>
          ) : (
            <ul className="an-insights-list">
              {report.dataQuality.map((dq: DataQualityIssue) => (
                <li key={dq.id} className="an-insight-row" data-tone="warn">
                  <div>
                    <strong>{dq.title} ({dq.count})</strong>
                    <div style={{ fontSize: 12, color: 'var(--admin-secondary)', marginTop: 2 }}>{dq.description}</div>
                  </div>
                  <Link href={dq.href} className="catalog-link no-print" style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                    Fix <ArrowRight size={12} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Privacy-safe storefront event taxonomy ({EVENT_TAXONOMY.length} events)</h2>
            <p>All customer names, phone numbers, emails, street addresses, custom shirt names and PINs/tokens are stripped automatically</p>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {EVENT_TAXONOMY.map(ev => (
            <code
              key={ev}
              style={{
                padding: '4px 8px',
                borderRadius: 5,
                background: '#f4f4f5',
                border: '1px solid var(--admin-line)',
                fontSize: 11.5,
              }}
            >
              {ev}
            </code>
          ))}
        </div>
      </section>
    </div>
  );
}

/* =========================================================
   MODULE O.1 — /admin/reports (Reports Centre Library)
   ========================================================= */
export function ReportsCentreView({ reportsState }: { reportsState: ReportsState }) {
  const router = useRouter();
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredPredefined = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PREDEFINED_REPORTS.filter(r => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.description.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [categoryFilter, search]);

  async function duplicateSaved(id: string) {
    setBusyId(id);
    try {
      await fetch('/admin-api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'duplicate-custom', revision: reportsState.revision, payload: { reportId: id } }),
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function deleteSaved(id: string) {
    setBusyId(id);
    try {
      await fetch('/admin-api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete-custom', revision: reportsState.revision, payload: { reportId: id } }),
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="an-workspace">
      <header className="admin-page-heading">
        <div>
          <h1>Reports centre</h1>
          <p>Standardized management reports, formula-safe CSV exports and saved custom domain queries.</p>
        </div>
        <div className="admin-page-controls">
          <Link href="/admin/reports/custom" className="catalog-btn catalog-btn-primary">
            <Plus size={14} /> Create custom report
          </Link>
        </div>
      </header>

      <ReportsSubnav />

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Saved custom reports ({reportsState.savedReports.length})</h2>
            <p>Reusable domain reports configured by your team</p>
          </div>
          <Link href="/admin/reports/custom" className="catalog-link" style={{ fontSize: 12 }}>
            Open builder →
          </Link>
        </div>

        {reportsState.savedReports.length === 0 ? (
          <div className="an-empty">
            <strong>No saved custom reports yet</strong>
            <span>Use the Custom Report Builder to group orders, products, inventory, payments or shipments by validated dimensions.</span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="catalog-table">
              <thead>
                <tr>
                  <th>Report name</th>
                  <th>Source</th>
                  <th>Grouped by</th>
                  <th>Default range</th>
                  <th>Updated</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {reportsState.savedReports.map(rep => (
                  <tr key={rep.id}>
                    <td>
                      <Link href={`/admin/reports/${rep.id}`} className="catalog-link">
                        <strong>{rep.name}</strong>
                      </Link>
                    </td>
                    <td>{rep.dataSource}</td>
                    <td>{rep.dimension}</td>
                    <td>{rep.preset}</td>
                    <td>{rep.updatedAt.slice(0, 10)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <Link href={`/admin/reports/${rep.id}`} className="catalog-btn" style={{ height: 28, fontSize: 11.5 }}>Open</Link>
                        <Link href={`/admin/reports/custom?edit=${rep.id}`} className="catalog-btn" style={{ height: 28, fontSize: 11.5 }}>Edit</Link>
                        <a href={`/admin-api/reports?export=csv&reportId=${rep.id}`} className="catalog-btn" style={{ height: 28, fontSize: 11.5 }}>
                          <Download size={12} /> CSV
                        </a>
                        <button type="button" className="catalog-btn" style={{ height: 28 }} disabled={busyId === rep.id} onClick={() => duplicateSaved(rep.id)} title="Duplicate">
                          <Copy size={12} />
                        </button>
                        <button type="button" className="catalog-btn" style={{ height: 28 }} disabled={busyId === rep.id} onClick={() => deleteSaved(rep.id)} title="Delete">
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Standard JerseyTZ reports ({filteredPredefined.length})</h2>
            <p>Verified financial, merchandising, football demand and logistics reports</p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input
              type="search"
              placeholder="Search reports…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="catalog-input"
              style={{ height: 32, width: 190, fontSize: 12 }}
            />
            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className="catalog-select"
              style={{ height: 32, fontSize: 12 }}
            >
              <option value="all">All categories</option>
              {reportCategories.map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Report</th>
                <th>Category</th>
                <th>Description</th>
                <th>Last exported</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredPredefined.map(rep => (
                <tr key={rep.id}>
                  <td>
                    <Link href={`/admin/reports/${rep.id}`} className="catalog-link">
                      <strong>{rep.name}</strong>
                    </Link>
                    {rep.sensitive && (
                      <span className="an-completeness-tag" style={{ marginLeft: 6 }}>
                        <Lock size={10} /> Restricted
                      </span>
                    )}
                  </td>
                  <td style={{ textTransform: 'capitalize', color: 'var(--admin-secondary)' }}>{rep.category}</td>
                  <td style={{ color: 'var(--admin-secondary)', fontSize: 12 }}>{rep.description}</td>
                  <td style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>
                    {reportsState.lastGeneratedAt[rep.id]?.slice(0, 16).replace('T', ' ') ?? '—'}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <Link href={`/admin/reports/${rep.id}`} className="catalog-btn" style={{ height: 28, fontSize: 11.5 }}>
                        <FileChartColumn size={12} /> View
                      </Link>
                      <a href={`/admin-api/reports?export=csv&reportId=${rep.id}`} className="catalog-btn" style={{ height: 28, fontSize: 11.5 }}>
                        <Download size={12} /> CSV
                      </a>
                    </div>
                  </td>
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
   MODULE O.2 — /admin/reports/[id] (Report Detail & A4 Print)
   ========================================================= */
export function ReportDetailView({
  generated,
  filters,
  options,
  hasLiveOrders,
}: {
  generated: GeneratedReportResult;
  filters: FullAnalyticsReport['filters'];
  options: FilterOptionSet;
  hasLiveOrders: boolean;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return generated.rows;
    return generated.rows.filter(r =>
      Object.values(r).some(v => v !== null && String(v).toLowerCase().includes(q)),
    );
  }, [generated.rows, search]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const pagedRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);

  const formatCell = (val: string | number | null | undefined, fmt?: string) => {
    if (val === null || val === undefined) return 'Unavailable';
    if (typeof val === 'number') {
      if (fmt === 'currency') return formatPrice(Math.round(val));
      if (fmt === 'percent') return `${val.toFixed(1)}%`;
      return new Intl.NumberFormat('en-TZ', { maximumFractionDigits: 2 }).format(val);
    }
    return val;
  };

  return (
    <div className="an-workspace">
      <PrintReportHeader
        title={generated.title}
        periodLabel={generated.periodLabel}
        generatedAt={generated.generatedAt}
      />

      <header className="admin-page-heading">
        <div>
          <div className="no-print" style={{ marginBottom: 4 }}>
            <Link href="/admin/reports" className="catalog-link" style={{ fontSize: 12 }}>← Back to Reports library</Link>
          </div>
          <h1>{generated.title}</h1>
          <p>{generated.description}</p>
        </div>
      </header>

      <ReportsSubnav />
      <AnalyticsControlsBar
        filters={filters}
        options={options}
        generatedAt={generated.generatedAt}
        exportReportId={generated.id}
        hasLiveOrders={hasLiveOrders}
      />

      <section className="an-kpi-grid" aria-label="Report summary metrics">
        {generated.summary.map(item => (
          <article key={item.label} className="an-kpi-card">
            <span className="an-kpi-head">{item.label}</span>
            <strong className="an-kpi-value">{item.value}</strong>
            <span className="an-kpi-foot">{generated.periodLabel}</span>
          </article>
        ))}
      </section>

      {generated.chartSeries && generated.chartSeries.some(s => s.value > 0) && (
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Visual summary</h2>
              <p>Top contributors for {generated.title.toLowerCase()}</p>
            </div>
          </div>
          <HorizontalBarList
            items={generated.chartSeries.slice(0, 10).map((s, idx) => ({
              id: `${s.label}-${idx}`,
              label: s.label,
              value: s.value,
            }))}
            format={generated.columns.find(c => c.align === 'right')?.format === 'currency' ? 'currency' : 'number'}
          />
        </section>
      )}

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Report records ({filteredRows.length})</h2>
            <p>Period: {generated.periodLabel}</p>
          </div>
          <div className="no-print" style={{ display: 'flex', gap: 8 }}>
            <input
              type="search"
              placeholder="Filter rows…"
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
              className="catalog-input"
              style={{ height: 32, width: 190, fontSize: 12 }}
            />
            <button type="button" className="catalog-btn" style={{ height: 32, fontSize: 12 }} onClick={() => window.print()}>
              <Printer size={13} /> Print A4 report
            </button>
          </div>
        </div>

        {pagedRows.length === 0 ? (
          <div className="an-empty">
            <strong>No qualifying rows in selected range</strong>
            <span>Change the date range above or clear row search to inspect records.</span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="catalog-table">
              <thead>
                <tr>
                  {generated.columns.map(col => (
                    <th key={col.key} style={{ textAlign: col.align ?? 'left' }}>{col.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {generated.columns.map(col => (
                      <td key={col.key} style={{ textAlign: col.align ?? 'left' }}>
                        {formatCell(row[col.key], col.format)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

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

      {generated.completenessNotes.length > 0 && (
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Methodology & data completeness notes</h2>
            </div>
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: 'var(--admin-secondary)', display: 'grid', gap: 4 }}>
            {generated.completenessNotes.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

/* =========================================================
   MODULE O.3 — /admin/reports/custom (Custom Report Builder)
   ========================================================= */
export function CustomReportBuilderView({
  reportsState,
  initialReport,
  initialPreview,
}: {
  reportsState: ReportsState;
  initialReport?: CustomReportConfig;
  initialPreview: GeneratedReportResult;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialReport?.name ?? 'Regional Order Sales');
  const [dataSource, setDataSource] = useState<CustomDataSource>(initialReport?.dataSource ?? 'orders');
  const [dimension, setDimension] = useState<string>(initialReport?.dimension ?? 'region');
  const [metrics, setMetrics] = useState<string[]>(initialReport?.metrics ?? ['count', 'units_sold', 'net_sales']);
  const [preset, setPreset] = useState<DateRangePreset>(initialReport?.preset ?? '30d');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(initialReport?.sortDir ?? 'desc');
  const [preview, setPreview] = useState<GeneratedReportResult>(initialPreview);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const schema = CUSTOM_SOURCE_SCHEMA[dataSource];

  function handleSourceChange(nextSource: CustomDataSource) {
    const nextSchema = CUSTOM_SOURCE_SCHEMA[nextSource];
    setDataSource(nextSource);
    setDimension(nextSchema.dimensions[0][0]);
    setMetrics([nextSchema.metrics[0][0]]);
  }

  function toggleMetric(metricId: string) {
    setMetrics(prev =>
      prev.includes(metricId)
        ? (prev.length > 1 ? prev.filter(m => m !== metricId) : prev)
        : [...prev, metricId],
    );
  }

  async function runLivePreview() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/admin-api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'preview-custom',
          payload: {
            config: { name: name || 'Preview report', dataSource, dimension, metrics, preset, sortBy: metrics[0], sortDir, chartType: 'bar' },
            filters: { range: preset },
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Preview failed');
      setPreview(json.preview);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to preview report.');
    } finally {
      setBusy(false);
    }
  }

  async function saveReport() {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/admin-api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-custom',
          revision: reportsState.revision,
          payload: {
            id: initialReport?.id,
            name,
            dataSource,
            dimension,
            metrics,
            preset,
            sortBy: metrics[0],
            sortDir,
            chartType: 'bar',
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to save custom report.');
      setStatusMsg('Saved custom report.');
      router.push(`/admin/reports/${json.meta.report.id}`);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="an-workspace">
      <header className="admin-page-heading">
        <div>
          <h1>{initialReport ? `Edit custom report · ${initialReport.name}` : 'Custom report builder'}</h1>
          <p>Build validated domain reports without raw SQL or incompatible metric joins.</p>
        </div>
      </header>

      <ReportsSubnav />

      {errorMsg && (
        <div className="an-notice" data-tone="warn">
          <AlertTriangle size={16} /> <div>{errorMsg}</div>
        </div>
      )}
      {statusMsg && (
        <div className="an-notice">
          <div>{statusMsg}</div>
        </div>
      )}

      <div className="an-grid-main-side">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Live preview: {preview.title}</h2>
              <p>{preview.periodLabel} · {preview.rows.length} grouped row(s)</p>
            </div>
          </div>

          {preview.chartSeries && preview.chartSeries.some(s => s.value > 0) && (
            <HorizontalBarList
              items={preview.chartSeries.map((c, idx) => ({
                id: `${c.label}-${idx}`,
                label: c.label,
                value: c.value,
              }))}
              format={preview.columns[1]?.format === 'currency' ? 'currency' : 'number'}
            />
          )}

          <div style={{ overflowX: 'auto' }}>
            <table className="catalog-table">
              <thead>
                <tr>
                  {preview.columns.map(c => (
                    <th key={c.key} style={{ textAlign: c.align ?? 'left' }}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 20).map((r, i) => (
                  <tr key={i}>
                    {preview.columns.map(c => (
                      <td key={c.key} style={{ textAlign: c.align ?? 'left' }}>
                        {typeof r[c.key] === 'number' && c.format === 'currency'
                          ? formatPrice(Number(r[c.key]))
                          : String(r[c.key] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Report configuration</h2>
              <p>Select source, dimension and compatible metrics</p>
            </div>
          </div>

          <div className="catalog-fields">
            <label className="catalog-field">
              <span>Report title</span>
              <input
                type="text"
                className="catalog-input"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Monthly Club Jersey Sales"
              />
            </label>

            <label className="catalog-field">
              <span>Domain data source</span>
              <select
                className="catalog-select"
                value={dataSource}
                onChange={e => handleSourceChange(e.target.value as CustomDataSource)}
              >
                {customDataSources.map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
            </label>

            <label className="catalog-field">
              <span>Group by dimension</span>
              <select
                className="catalog-select"
                value={dimension}
                onChange={e => setDimension(e.target.value)}
              >
                {schema.dimensions.map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
            </label>

            <div className="catalog-field">
              <span>Compatible metrics</span>
              <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
                {schema.metrics.map(([id, label]) => (
                  <label key={id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                    <input
                      type="checkbox"
                      checked={metrics.includes(id)}
                      onChange={() => toggleMetric(id)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            <label className="catalog-field">
              <span>Default date range</span>
              <select
                className="catalog-select"
                value={preset}
                onChange={e => setPreset(e.target.value as DateRangePreset)}
              >
                {dateRangePresets.filter(([id]) => id !== 'custom').map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
            </label>

            <label className="catalog-field">
              <span>Sort direction</span>
              <select
                className="catalog-select"
                value={sortDir}
                onChange={e => setSortDir(e.target.value as 'asc' | 'desc')}
              >
                <option value="desc">Highest first (Descending)</option>
                <option value="asc">Lowest first (Ascending)</option>
              </select>
            </label>

            <div style={{ display: 'flex', gap: 8, paddingTop: 6 }}>
              <button type="button" className="catalog-btn" disabled={busy} onClick={runLivePreview}>
                Update preview
              </button>
              <button type="button" className="catalog-btn catalog-btn-primary" disabled={busy} onClick={saveReport}>
                Save report
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

/* =========================================================
   MODULE O.4 — /admin/reports/settings (Preferences & Registry)
   ========================================================= */
export function ReportsSettingsView({
  reportsState,
  dataQuality,
}: {
  reportsState: ReportsState;
  dataQuality: readonly DataQualityIssue[];
}) {
  const router = useRouter();
  const [defaultPreset, setDefaultPreset] = useState<DateRangePreset>(reportsState.settings.defaultDatePreset);
  const [slowDays, setSlowDays] = useState<number>(reportsState.settings.slowMovingDays);
  const [csvBom, setCsvBom] = useState<boolean>(reportsState.settings.csvIncludeBom);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function savePreferences() {
    setBusy(true);
    setSavedNotice(null);
    try {
      const res = await fetch('/admin-api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-settings',
          revision: reportsState.revision,
          payload: {
            defaultDatePreset: defaultPreset,
            slowMovingDays: slowDays,
            csvIncludeBom: csvBom,
          },
        }),
      });
      if (res.ok) {
        setSavedNotice('Reporting preferences saved.');
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="an-workspace">
      <header className="admin-page-heading">
        <div>
          <h1>Reporting settings & metric registry</h1>
          <p>Configure store reporting defaults and inspect JerseyTZ’s canonical metric definitions.</p>
        </div>
      </header>

      <ReportsSubnav />

      {savedNotice && <div className="an-notice"><div>{savedNotice}</div></div>}

      <div className="an-grid-2">
        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Reporting preferences</h2>
              <p>Applied across analytics workspaces and CSV exports</p>
            </div>
          </div>
          <div className="catalog-fields">
            <label className="catalog-field">
              <span>Reporting timezone</span>
              <input type="text" className="catalog-input" value={`${ANALYTICS_TIMEZONE} (UTC+03:00)`} disabled />
            </label>

            <label className="catalog-field">
              <span>Default date range preset</span>
              <select
                className="catalog-select"
                value={defaultPreset}
                onChange={e => setDefaultPreset(e.target.value as DateRangePreset)}
              >
                {dateRangePresets.filter(([id]) => id !== 'custom').map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
            </label>

            <label className="catalog-field">
              <span>Slow-moving stock threshold (days)</span>
              <input
                type="number"
                min={7}
                max={365}
                className="catalog-input"
                value={slowDays}
                onChange={e => setSlowDays(Number(e.target.value))}
              />
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input type="checkbox" checked={csvBom} onChange={e => setCsvBom(e.target.checked)} />
              Include UTF-8 BOM in exported CSV files for Excel compatibility
            </label>

            <div>
              <button type="button" className="catalog-btn catalog-btn-primary" disabled={busy} onClick={savePreferences}>
                Save preferences
              </button>
            </div>
          </div>
        </section>

        <section className="an-card">
          <div className="an-card-head">
            <div>
              <h2>Repository data quality check</h2>
              <p>Missing costs, SKUs, or unverified balances impacting report coverage</p>
            </div>
          </div>
          {dataQuality.length === 0 ? (
            <div className="an-empty">
              <strong>All data completeness checks passed</strong>
            </div>
          ) : (
            <ul className="an-insights-list">
              {dataQuality.map(d => (
                <li key={d.id} className="an-insight-row" data-tone="warn">
                  <div>
                    <strong>{d.title} ({d.count})</strong>
                    <div style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>{d.description}</div>
                  </div>
                  <Link href={d.href} className="catalog-link" style={{ fontSize: 12 }}>Resolve →</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="an-card">
        <div className="an-card-head">
          <div>
            <h2>Centralized metric registry ({Object.keys(METRIC_REGISTRY).length} definitions)</h2>
            <p>Single source of truth shared across Overview, Analytics workspaces, Reports Centre and CSV exports</p>
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Formula</th>
                <th>Authoritative source</th>
                <th>Date attribution</th>
                <th>Completeness rule</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(METRIC_REGISTRY).map(m => (
                <tr key={m.id}>
                  <td>
                    <strong>{m.name}</strong>
                    <div style={{ fontSize: 11.5, color: 'var(--admin-secondary)' }}>{m.description}</div>
                  </td>
                  <td><code style={{ fontSize: 11 }}>{m.formula}</code></td>
                  <td style={{ fontSize: 12 }}>{m.dataSource}</td>
                  <td style={{ fontSize: 12 }}>{m.dateAttribution.replace(/_/g, ' ')}</td>
                  <td style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>{m.completenessRequirement}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
