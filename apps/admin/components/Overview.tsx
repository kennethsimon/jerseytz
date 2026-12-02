import Image from 'next/image';
import Link from 'next/link';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Banknote, ChevronDown, CircleHelp, Database, Package, Shirt, ShoppingBag, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Dashboard, Range } from '../lib/dashboard';
import { formatFullDate, formatMoney, formatNumber, formatPercent, formatPeriod } from '../lib/format';
import { RangeSelector } from './RangeSelector';
import { RevenueChart } from './RevenueChart';
import { fulfillmentLabels, OrdersTable, paymentLabels } from './Tables';

const metricDefinitions = [
  { id: 'revenue', label: 'Total revenue', icon: Banknote, format: formatMoney },
  { id: 'orders', label: 'Total orders', icon: ShoppingBag, format: formatNumber },
  { id: 'average', label: 'Average order value', icon: Package, format: formatMoney },
  { id: 'customers', label: 'Total customers', icon: Users, format: formatNumber },
] as const;

function Panel({ title, subtitle, action, children, className = '' }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`admin-panel ${className}`} aria-label={title}>
    <header className="admin-panel-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</header>
    {children}
  </section>;
}

function Empty({ heading, children }: { heading: string; children: ReactNode }) {
  return <div className="admin-empty"><strong>{heading}</strong><p>{children}</p></div>;
}

function Metrics({ data }: { data: Dashboard | null }) {
  return <section className="admin-metrics" aria-label="Key metrics">
    {metricDefinitions.map(({ id, label, icon: Icon, format }) => {
      const metric = data?.metrics[id];
      const change = metric?.change ?? null;
      const value = metric ? format(metric.value) : '—';
      const money = metric && format === formatMoney ? value.match(/^(\S+\s+)(.+)$/) : null;
      return <article className="admin-metric" key={id}>
        <h2>{label}<Icon size={17} aria-hidden="true" /></h2>
        <p>{money ? <><span className="admin-kpi-currency">{money[1]}</span>{money[2]}</> : value}</p>
        <div className="admin-comparison">{change !== null ? <>
          <span className="admin-delta" data-trend={change > 0 ? 'up' : change < 0 ? 'down' : undefined}>
            {change > 0 && <ArrowUpRight size={13} aria-hidden="true" />}
            {change < 0 && <ArrowDownRight size={13} aria-hidden="true" />}
            {formatPercent(change)}
          </span><span title={data ? formatPeriod(data.comparison.start, data.comparison.end) : undefined}>vs prior period</span>
        </> : <span>{data ? 'No comparison available' : 'Data unavailable'}</span>}</div>
      </article>;
    })}
  </section>;
}

function OrdersBreakdown({ data }: { data: Dashboard }) {
  const paymentClass = { paid: 'green', pending: 'amber', review: 'red', cancelled: 'gray' };
  const nonzero = data.payments.filter(item => item.count > 0);
  return <div className="admin-order-breakdown">
    <div className="admin-order-summary">
      <div className="admin-order-total"><strong>{formatNumber(data.metrics.orders.value)}</strong><span>orders placed</span></div>
      <div className="admin-status-bar" aria-hidden="true">{nonzero.map(item => <span key={item.status}
        data-color={paymentClass[item.status]} style={{ flexGrow: item.count }} />)}</div>
      <ul className="admin-payment-stats">{data.payments.map(({ status, count }) => <li key={status}>
        <i data-color={paymentClass[status]} aria-hidden="true" /><span>{status === 'pending' ? 'Pending payment' : paymentLabels[status]}</span><strong>{formatNumber(count)}</strong>
      </li>)}</ul>
    </div>
    <details className="admin-fulfillment">
      <summary>Fulfillment of paid orders <ChevronDown size={17} aria-hidden="true" /></summary>
      <ul>{data.fulfillment.filter(item => item.status !== 'cancelled').map(({ status, count }) =>
        <li key={status}><span>{fulfillmentLabels[status]}</span><strong>{formatNumber(count)}</strong></li>)}</ul>
    </details>
  </div>;
}

export function Overview({ range, data }: { range: Range; data: Dashboard | null }) {
  return <div className="admin-overview">
    <header className="admin-page-heading">
      <div><h1>Overview</h1><p>Sales performance, recent orders and work that needs attention.</p></div>
      <div className="admin-page-controls">
        {data && <span className="admin-period-label">{formatPeriod(data.period.start, data.period.end)}</span>}
        <RangeSelector range={range} />
      </div>
    </header>
    {data?.source === 'preview' ? <div className="admin-preview-banner">
      <span className="admin-preview-badge"><i aria-hidden="true" />Preview data</span>
      <p>Illustrative orders and stock for this development workspace.</p>
    </div> : !data && <div className="admin-preview-banner"><Database size={16} aria-hidden="true" /><p>Dashboard data is unavailable. Try refreshing this page in a moment.</p></div>}
    <Metrics data={data} />

    <div className="admin-split admin-overview-primary">
      <Panel title="Revenue over time" subtitle={data ? `Paid order revenue · ${data.range.aggregation === 'day' ? 'Daily' : data.range.aggregation === 'week' ? 'Weekly' : 'Monthly'} · TZS` : 'Paid order revenue in TZS'}
        action={<Link href={`/admin/analytics/sales?range=${range.id}`} className="catalog-link" style={{ fontSize: 12 }}>Sales analytics →</Link>}
        className="admin-revenue-panel">
        {data && data.revenue.length > 0 ? <RevenueChart key={range.id} series={data.revenue} aggregation={range.aggregation} />
          : <Empty heading="No revenue data">{data ? 'No sales were recorded in this date range.' : 'Revenue will appear once order data is available.'}</Empty>}
      </Panel>
      <Panel title="Needs attention" subtitle="Orders in range and current stock">
        {data?.attention.some(item => item.count > 0) ? <ul className="admin-attention">
          {data.attention.filter(item => item.count > 0).map(item => <li key={item.id}>
            <i data-severity={item.severity} aria-hidden="true" />
            <div>{item.href ? <Link href={item.href}>{item.title}<ArrowRight size={14} aria-hidden="true" /></Link> : <strong>{item.title}</strong>}<p>{item.description}</p></div>
            <span className="admin-count">{formatNumber(item.count)}</span>
          </li>)}
        </ul> : <Empty heading={data ? 'Nothing needs attention' : 'Attention data unavailable'}>{data ? 'No items require review for the selected period or current stock.' : 'Operational items will appear when records are connected.'}</Empty>}
      </Panel>
    </div>

    <div className="admin-split admin-overview-secondary">
      <Panel title="Recent orders" subtitle="Latest orders within the selected period" action={<Link href="/admin/orders" className="catalog-link" style={{ fontSize: 12 }}>View all orders →</Link>} className="admin-recent-panel">
        {data?.orders.length ? <OrdersTable orders={data.orders} /> : <Empty heading="No recent orders">Orders will appear here when records are available.</Empty>}
      </Panel>
      <Panel title="Orders overview" subtitle="Payment status in the selected period" action={<Link href={`/admin/analytics?range=${range.id}`} className="catalog-link" style={{ fontSize: 12 }}>Analytics →</Link>}>
        {data ? <OrdersBreakdown data={data} /> : <Empty heading="No order data">Order and fulfillment totals will appear here.</Empty>}
      </Panel>
    </div>

    <div className="admin-split admin-overview-secondary">
      <Panel title="Best-selling products" subtitle="Ranked by units in paid orders" action={<Link href={`/admin/analytics/products?range=${range.id}`} className="catalog-link" style={{ fontSize: 12 }}>Product analytics →</Link>}>
        {data?.products.length ? <ul className="admin-product-list">{data.products.map(product => <li key={product.id}>
          <div className="admin-product-photo">{product.image ? <Image src={product.image} width={42} height={42} alt="" unoptimized /> : <Shirt size={19} aria-hidden="true" />}</div>
          <div><strong>{product.name}</strong><small>{product.season} · {product.edition}</small></div>
          <div className="admin-product-sales"><strong>{formatMoney(product.revenue)}</strong><small>{formatNumber(product.units)} sold</small></div>
        </li>)}</ul> : <Empty heading="No product sales">Paid product sales will appear here.</Empty>}
      </Panel>
      <Panel title="Inventory health" subtitle={data ? `Variant snapshot · ${formatFullDate(data.inventory.asOf)}` : 'Variant stock snapshot'} action={<Link href="/admin/analytics/inventory" className="catalog-link" style={{ fontSize: 12 }}>Inventory analytics →</Link>}>
        {data ? <dl className="admin-inventory">
          <div><dt>Active products</dt><dd>{formatNumber(data.inventory.activeProducts)}</dd></div>
          <div><dt>Available units</dt><dd>{formatNumber(data.inventory.availableUnits)}</dd></div>
          <div><dt>Low-stock variants</dt><dd>{formatNumber(data.inventory.lowStock)}</dd></div>
          <div><dt>Out-of-stock variants</dt><dd>{formatNumber(data.inventory.outOfStock)}</dd></div>
        </dl> : <Empty heading="Stock data unavailable">Inventory will appear once variant quantities are connected.</Empty>}
        <p className="admin-inventory-note"><CircleHelp size={15} aria-hidden="true" />Stock is tracked by variant, including size and edition.</p>
      </Panel>
    </div>
  </div>;
}

export function OverviewLoading() {
  return <div className="admin-overview" role="status" aria-label="Loading overview">
    <header className="admin-page-heading"><div><h1>Overview</h1><p>Loading dashboard data…</p></div></header>
    <div className="admin-metrics" aria-hidden="true">
      {metricDefinitions.map(({ id }) => <div className="admin-metric admin-skeleton" key={id}><i /><i /><i /></div>)}
    </div>
    <div className="admin-split admin-overview-primary" aria-hidden="true">
      <div className="admin-panel admin-skeleton"><i /><i /></div>
      <div className="admin-panel admin-skeleton"><i /><i /></div>
    </div>
    <div className="admin-split admin-overview-secondary" aria-hidden="true">
      <div className="admin-panel admin-skeleton"><h2>Recent orders</h2><i /><i /><i /><i /></div>
    </div>
  </div>;
}
