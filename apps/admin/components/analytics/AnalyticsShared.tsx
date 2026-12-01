'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowDownRight,
  ArrowUpRight,
  CircleHelp,
  Download,
  Filter,
  Printer,
  X,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { formatPrice } from '../../lib/commerce';
import {
  ANALYTICS_TIMEZONE,
  comparisonModes,
  dateRangePresets,
  defaultAnalyticsFilters,
  METRIC_REGISTRY,
  serializeAnalyticsFilters,
  timeGranularities,
  type AnalyticsFilters,
  type CompletenessMetric,
  type MetricFormat,
} from '../../lib/analytics/metrics';
import type { TimeSeriesBucketPoint } from '../../lib/analytics/engine';

export const ANALYTICS_TABS = [
  { href: '/admin/analytics', label: 'Overview' },
  { href: '/admin/analytics/sales', label: 'Sales' },
  { href: '/admin/analytics/finance', label: 'Finance' },
  { href: '/admin/analytics/products', label: 'Products' },
  { href: '/admin/analytics/teams', label: 'Clubs & teams' },
  { href: '/admin/analytics/inventory', label: 'Inventory' },
  { href: '/admin/analytics/customers', label: 'Customers' },
  { href: '/admin/analytics/geography', label: 'Geography' },
  { href: '/admin/analytics/personalization', label: 'Personalization' },
  { href: '/admin/analytics/marketing', label: 'Marketing' },
  { href: '/admin/analytics/payments', label: 'Payments' },
  { href: '/admin/analytics/delivery', label: 'Delivery' },
  { href: '/admin/analytics/storefront', label: 'Storefront' },
] as const;

export const REPORTS_TABS = [
  { href: '/admin/reports', label: 'Reports library' },
  { href: '/admin/reports/custom', label: 'Custom report builder' },
  { href: '/admin/reports/settings', label: 'Settings & definitions' },
  { href: '/admin/analytics', label: 'Analytics workspaces →' },
] as const;

export function formatMetricValue(value: number | null | undefined, format: MetricFormat = 'number'): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Unavailable';
  if (format === 'currency') return formatPrice(Math.round(value));
  if (format === 'percent') return `${value.toFixed(1)}%`;
  if (format === 'hours') return `${value.toFixed(1)}h`;
  if (format === 'ratio') return `${value.toFixed(2)}×`;
  return new Intl.NumberFormat('en-TZ', { maximumFractionDigits: 1 }).format(value);
}

export function AnalyticsSubnav({ filters }: { filters: AnalyticsFilters }) {
  const pathname = usePathname();
  const qs = serializeAnalyticsFilters(filters);
  const suffix = qs ? `?${qs}` : '';

  return (
    <nav className="an-subnav no-print" aria-label="Analytics sections">
      {ANALYTICS_TABS.map(tab => {
        const active = pathname === tab.href;
        return (
          <Link key={tab.href} href={`${tab.href}${suffix}`} data-active={active ? 'true' : undefined}>
            {tab.label}
          </Link>
        );
      })}
      <Link href={`/admin/reports${suffix}`} style={{ marginLeft: 'auto' }}>
        Reports centre →
      </Link>
    </nav>
  );
}

export function ReportsSubnav() {
  const pathname = usePathname();
  return (
    <nav className="an-subnav no-print" aria-label="Reports sections">
      {REPORTS_TABS.map(tab => {
        const active = tab.href === '/admin/reports'
          ? pathname === '/admin/reports' || (pathname.startsWith('/admin/reports/') && !pathname.startsWith('/admin/reports/custom') && !pathname.startsWith('/admin/reports/settings'))
          : pathname === tab.href;
        return (
          <Link key={tab.href} href={tab.href} data-active={active ? 'true' : undefined}>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

export type FilterOptionSet = {
  products?: readonly { id: string; label: string }[];
  categories?: readonly { id: string; label: string }[];
  collections?: readonly { id: string; label: string }[];
  teams?: readonly { id: string; label: string }[];
  leagues?: readonly { id: string; label: string }[];
  brands?: readonly { id: string; label: string }[];
  sizes?: readonly string[];
  seasons?: readonly string[];
  sources?: readonly string[];
  segments?: readonly { id: string; label: string }[];
  regions?: readonly string[];
  locations?: readonly { id: string; label: string }[];
  paymentMethods?: readonly string[];
};

export function AnalyticsControlsBar({
  filters,
  options,
  generatedAt,
  exportScope,
  exportReportId,
  hasLiveOrders = true,
  allowedDimensions = ['category', 'teamId', 'leagueId', 'brandId', 'size', 'region', 'source', 'paymentMethod'],
}: {
  filters: AnalyticsFilters;
  options?: FilterOptionSet;
  generatedAt: string;
  exportScope?: string;
  exportReportId?: string;
  hasLiveOrders?: boolean;
  allowedDimensions?: readonly (keyof AnalyticsFilters)[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [showFilters, setShowFilters] = useState(false);

  function updateFilter(patch: Partial<AnalyticsFilters>) {
    const next = { ...filters, ...patch };
    const qs = serializeAnalyticsFilters(next);
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function resetAllFilters() {
    const clean: AnalyticsFilters = {
      ...defaultAnalyticsFilters(),
      preset: filters.preset,
      from: filters.from,
      to: filters.to,
      compare: filters.compare,
      granularity: filters.granularity,
    };
    const qs = serializeAnalyticsFilters(clean);
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const activeFilterEntries = useMemo(() => {
    const labels: [keyof AnalyticsFilters, string, string][] = [];
    if (filters.productId) labels.push(['productId', 'Product', options?.products?.find(p => p.id === filters.productId)?.label ?? filters.productId]);
    if (filters.category) labels.push(['category', 'Category', filters.category]);
    if (filters.collectionId) labels.push(['collectionId', 'Collection', options?.collections?.find(c => c.id === filters.collectionId)?.label ?? filters.collectionId]);
    if (filters.teamId) labels.push(['teamId', 'Team', options?.teams?.find(t => t.id === filters.teamId)?.label ?? filters.teamId]);
    if (filters.leagueId) labels.push(['leagueId', 'League', options?.leagues?.find(l => l.id === filters.leagueId)?.label ?? filters.leagueId]);
    if (filters.brandId) labels.push(['brandId', 'Brand', options?.brands?.find(b => b.id === filters.brandId)?.label ?? filters.brandId]);
    if (filters.size) labels.push(['size', 'Size', filters.size]);
    if (filters.season) labels.push(['season', 'Season', filters.season]);
    if (filters.source) labels.push(['source', 'Channel', filters.source]);
    if (filters.segmentId) labels.push(['segmentId', 'Segment', options?.segments?.find(s => s.id === filters.segmentId)?.label ?? filters.segmentId]);
    if (filters.region) labels.push(['region', 'Region', filters.region]);
    if (filters.locationId) labels.push(['locationId', 'Location', options?.locations?.find(l => l.id === filters.locationId)?.label ?? filters.locationId]);
    if (filters.paymentMethod) labels.push(['paymentMethod', 'Payment', filters.paymentMethod]);
    return labels;
  }, [filters, options]);

  const currentQs = searchParams.toString();
  const exportHref = exportReportId
    ? `/admin-api/reports?export=csv&reportId=${encodeURIComponent(exportReportId)}${currentQs ? `&${currentQs}` : ''}`
    : exportScope
      ? `/admin-api/reports?export=analytics-csv&scope=${encodeURIComponent(exportScope)}${currentQs ? `&${currentQs}` : ''}`
      : null;

  return (
    <section className="an-controls-card no-print" aria-label="Analytics controls">
      <div className="an-controls-top">
        <div className="an-controls-group">
          <label className="an-control-field">
            <span>Date range</span>
            <select
              value={filters.preset}
              onChange={e => updateFilter({ preset: e.target.value as AnalyticsFilters['preset'] })}
            >
              {dateRangePresets.map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>

          {filters.preset === 'custom' && (
            <>
              <label className="an-control-field">
                <span>From</span>
                <input
                  type="date"
                  value={filters.from}
                  onChange={e => updateFilter({ from: e.target.value })}
                />
              </label>
              <label className="an-control-field">
                <span>To</span>
                <input
                  type="date"
                  value={filters.to}
                  onChange={e => updateFilter({ to: e.target.value })}
                />
              </label>
            </>
          )}

          <label className="an-control-field">
            <span>Compare</span>
            <select
              value={filters.compare}
              onChange={e => updateFilter({ compare: e.target.value as AnalyticsFilters['compare'] })}
            >
              {comparisonModes.map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>

          {filters.compare === 'custom' && (
            <>
              <label className="an-control-field">
                <span>Cmp from</span>
                <input
                  type="date"
                  value={filters.compareFrom}
                  onChange={e => updateFilter({ compareFrom: e.target.value })}
                />
              </label>
              <label className="an-control-field">
                <span>Cmp to</span>
                <input
                  type="date"
                  value={filters.compareTo}
                  onChange={e => updateFilter({ compareTo: e.target.value })}
                />
              </label>
            </>
          )}

          <label className="an-control-field">
            <span>Interval</span>
            <select
              value={filters.granularity}
              onChange={e => updateFilter({ granularity: e.target.value as AnalyticsFilters['granularity'] })}
            >
              {timeGranularities.map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>

          {options && allowedDimensions.length > 0 && (
            <button
              type="button"
              className="catalog-btn"
              style={{ height: 32, fontSize: 12 }}
              onClick={() => setShowFilters(v => !v)}
            >
              <Filter size={13} />
              Filters{activeFilterEntries.length > 0 ? ` (${activeFilterEntries.length})` : ''}
            </button>
          )}
        </div>

        <div className="an-controls-group">
          <span className="an-freshness" data-synthetic={!hasLiveOrders ? 'true' : undefined} title={`Timezone: ${ANALYTICS_TIMEZONE}`}>
            <i aria-hidden="true" />
            {hasLiveOrders ? 'Live operational records' : 'Workspace repository (0 live orders)'} · EAT ({generatedAt.slice(11, 16)})
          </span>

          {exportHref && (
            <a href={exportHref} className="catalog-btn" style={{ height: 32, fontSize: 12 }}>
              <Download size={13} /> Export CSV
            </a>
          )}

          <button
            type="button"
            className="catalog-btn"
            style={{ height: 32, fontSize: 12 }}
            onClick={() => window.print()}
          >
            <Printer size={13} /> Print
          </button>
        </div>
      </div>

      {showFilters && options && (
        <div className="an-filter-grid">
          {allowedDimensions.includes('category') && options.categories && (
            <label>
              Category
              <select value={filters.category} onChange={e => updateFilter({ category: e.target.value })}>
                <option value="">All categories</option>
                {options.categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
          )}
          {allowedDimensions.includes('collectionId') && options.collections && (
            <label>
              Collection
              <select value={filters.collectionId} onChange={e => updateFilter({ collectionId: e.target.value })}>
                <option value="">All collections</option>
                {options.collections.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
          )}
          {allowedDimensions.includes('teamId') && options.teams && (
            <label>
              Club / national team
              <select value={filters.teamId} onChange={e => updateFilter({ teamId: e.target.value })}>
                <option value="">All teams</option>
                {options.teams.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
          )}
          {allowedDimensions.includes('leagueId') && options.leagues && (
            <label>
              League
              <select value={filters.leagueId} onChange={e => updateFilter({ leagueId: e.target.value })}>
                <option value="">All leagues</option>
                {options.leagues.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </label>
          )}
          {allowedDimensions.includes('brandId') && options.brands && (
            <label>
              Brand
              <select value={filters.brandId} onChange={e => updateFilter({ brandId: e.target.value })}>
                <option value="">All brands</option>
                {options.brands.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
              </select>
            </label>
          )}
          {allowedDimensions.includes('size') && options.sizes && (
            <label>
              Size
              <select value={filters.size} onChange={e => updateFilter({ size: e.target.value })}>
                <option value="">All sizes</option>
                {options.sizes.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          )}
          {allowedDimensions.includes('region') && options.regions && (
            <label>
              Region
              <select value={filters.region} onChange={e => updateFilter({ region: e.target.value })}>
                <option value="">All Tanzania regions</option>
                {options.regions.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
          )}
          {allowedDimensions.includes('source') && options.sources && (
            <label>
              Order channel
              <select value={filters.source} onChange={e => updateFilter({ source: e.target.value })}>
                <option value="">All channels</option>
                {options.sources.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          )}
          {allowedDimensions.includes('segmentId') && options.segments && (
            <label>
              Customer segment
              <select value={filters.segmentId} onChange={e => updateFilter({ segmentId: e.target.value })}>
                <option value="">All segments</option>
                {options.segments.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
          )}
          {allowedDimensions.includes('locationId') && options.locations && (
            <label>
              Stock location
              <select value={filters.locationId} onChange={e => updateFilter({ locationId: e.target.value })}>
                <option value="">All locations</option>
                {options.locations.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </label>
          )}
          {allowedDimensions.includes('paymentMethod') && options.paymentMethods && (
            <label>
              Payment method
              <select value={filters.paymentMethod} onChange={e => updateFilter({ paymentMethod: e.target.value })}>
                <option value="">All methods</option>
                {options.paymentMethods.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          )}
        </div>
      )}

      {activeFilterEntries.length > 0 && (
        <div className="an-active-pills">
          {activeFilterEntries.map(([key, label, val]) => (
            <span className="an-pill" key={key}>
              <span>{label}: <strong>{val}</strong></span>
              <button type="button" aria-label={`Remove ${label} filter`} onClick={() => updateFilter({ [key]: '' })}>
                <X size={12} />
              </button>
            </span>
          ))}
          <button
            type="button"
            className="catalog-link"
            style={{ fontSize: 11.5, border: 0, background: 'none', cursor: 'pointer' }}
            onClick={resetAllFilters}
          >
            Clear all filters
          </button>
        </div>
      )}
    </section>
  );
}

export function MetricDefinitionTooltip({ metricId }: { metricId?: string }) {
  if (!metricId || !METRIC_REGISTRY[metricId]) return null;
  const def = METRIC_REGISTRY[metricId];
  return (
    <details className="an-def-details no-print">
      <summary aria-label={`Definition for ${def.name}`} title="View metric formula and source">
        <CircleHelp size={13} />
      </summary>
      <div className="an-def-popover">
        <strong>{def.name}</strong>
        <span>{def.description}</span>
        <div className="an-def-formula">{def.formula}</div>
        <small>Source: {def.dataSource} · Attribution: {def.dateAttribution.replace(/_/g, ' ')}</small>
        <small>{def.completenessRequirement}</small>
      </div>
    </details>
  );
}

export function MetricCard({
  label,
  metric,
  format = 'currency',
  metricId,
  invertSentiment = false,
  subtitle,
}: {
  label: string;
  metric: CompletenessMetric;
  format?: MetricFormat;
  metricId?: string;
  invertSentiment?: boolean;
  subtitle?: string;
}) {
  const unavailable = metric.status === 'unavailable' || metric.value === null;
  const delta = metric.changePct;
  const trend = delta === null || delta === 0
    ? 'neutral'
    : (delta > 0 && !invertSentiment) || (delta < 0 && invertSentiment)
      ? 'positive'
      : 'negative';

  return (
    <article className="an-kpi-card">
      <div className="an-kpi-head">
        <span className="an-kpi-title">{label}</span>
        <MetricDefinitionTooltip metricId={metricId} />
      </div>
      <div className="an-kpi-value" data-unavailable={unavailable ? 'true' : undefined}>
        {unavailable ? 'Cost / data required' : formatMetricValue(metric.value, format)}
      </div>
      <div className="an-kpi-foot">
        {delta !== null ? (
          <>
            <span className="an-delta" data-trend={trend}>
              {delta > 0 && <ArrowUpRight size={12} aria-hidden="true" />}
              {delta < 0 && <ArrowDownRight size={12} aria-hidden="true" />}
              {delta > 0 ? '+' : ''}{delta.toFixed(1)}%
            </span>
            <span>vs prior ({formatMetricValue(metric.previous, format)})</span>
          </>
        ) : metric.previous === 0 ? (
          <span>Prior: {formatMetricValue(0, format)} (new baseline)</span>
        ) : subtitle ? (
          <span>{subtitle}</span>
        ) : (
          <span>Selected period</span>
        )}

        {metric.status === 'partial' && (
          <span className="an-completeness-tag" title={metric.note}>
            Partial{typeof metric.coveragePct === 'number' ? ` (${metric.coveragePct}% covered)` : ''}
          </span>
        )}
        {metric.status === 'unavailable' && (
          <span className="an-completeness-tag" data-status="unavailable" title={metric.note}>
            Incomplete source
          </span>
        )}
      </div>
    </article>
  );
}

export type SeriesOption = {
  key: keyof TimeSeriesBucketPoint;
  comparisonKey?: keyof TimeSeriesBucketPoint;
  label: string;
  format: MetricFormat;
  accent?: 'ink' | 'red';
};

export function TimeSeriesChart({
  points,
  seriesOptions,
  title,
  subtitle,
}: {
  points: readonly TimeSeriesBucketPoint[];
  seriesOptions: readonly SeriesOption[];
  title: string;
  subtitle?: string;
}) {
  const [selectedKey, setSelectedKey] = useState<string>(String(seriesOptions[0]?.key ?? 'netSales'));
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const activeSeries = seriesOptions.find(s => String(s.key) === selectedKey) ?? seriesOptions[0];
  const values = points.map(p => Number(p[activeSeries.key] ?? 0));
  const cmpValues = activeSeries.comparisonKey
    ? points.map(p => {
        const v = p[activeSeries.comparisonKey!];
        return typeof v === 'number' ? v : null;
      })
    : [];
  const hasComparisonLine = cmpValues.some(v => v !== null);

  const allPositive = [
    ...values,
    ...cmpValues.filter((v): v is number => v !== null),
  ];
  const maxVal = Math.max(1, ...allPositive);
  const hasAnyActivity = allPositive.some(v => v > 0);

  const width = 760;
  const height = 228;
  const padLeft = 64;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const xAt = (i: number) => (points.length <= 1 ? padLeft + plotW / 2 : padLeft + (i / (points.length - 1)) * plotW);
  const yAt = (v: number) => padTop + plotH - (Math.max(0, v) / maxVal) * plotH;

  const linePath = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
  const areaPath = values.length > 0
    ? `${linePath} L${xAt(values.length - 1).toFixed(1)},${(padTop + plotH).toFixed(1)} L${xAt(0).toFixed(1)},${(padTop + plotH).toFixed(1)} Z`
    : '';

  const cmpPath = hasComparisonLine
    ? cmpValues
        .map((v, i) => (v === null ? '' : `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`))
        .filter(Boolean)
        .join(' ')
    : '';

  const inspectIdx = activeIndex !== null && points[activeIndex] ? activeIndex : points.length - 1;
  const inspectPoint = points[inspectIdx];
  const strokeColor = activeSeries.accent === 'ink' ? '#171717' : '#e60032';
  const fillArea = activeSeries.accent === 'ink' ? 'rgba(23,23,23,0.04)' : '#fff0f3';

  return (
    <div className="an-card">
      <div className="an-card-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {seriesOptions.length > 1 && (
          <div className="an-ts-tabs no-print" role="tablist" aria-label={`${title} metric`}>
            {seriesOptions.map(opt => (
              <button
                key={String(opt.key)}
                type="button"
                role="tab"
                aria-selected={String(opt.key) === String(activeSeries.key)}
                data-active={String(opt.key) === String(activeSeries.key) ? 'true' : undefined}
                onClick={() => setSelectedKey(String(opt.key))}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {!points.length || !hasAnyActivity ? (
        <div className="an-empty">
          <strong>No recorded {activeSeries.label.toLowerCase()} in this period</strong>
          <span>Adjust the date range or filters above to inspect verified store activity.</span>
        </div>
      ) : (
        <div className="an-ts-wrap">
          <div className="an-ts-toolbar">
            {inspectPoint && (
              <div className="an-ts-readout" aria-live="polite">
                <span>
                  <strong>{inspectPoint.label}</strong> ({inspectPoint.startYmd === inspectPoint.endYmd ? inspectPoint.startYmd : `${inspectPoint.startYmd} – ${inspectPoint.endYmd}`}):{' '}
                  <strong>{formatMetricValue(values[inspectIdx], activeSeries.format)}</strong>
                </span>
                {hasComparisonLine && cmpValues[inspectIdx] !== null && (
                  <span style={{ color: 'var(--admin-secondary)' }}>
                    Comparison: {formatMetricValue(cmpValues[inspectIdx], activeSeries.format)}
                  </span>
                )}
              </div>
            )}
            <div className="an-ts-legend">
              <span>
                <i className="an-ts-swatch" style={{ background: strokeColor }} aria-hidden="true" />
                Current period
              </span>
              {hasComparisonLine && (
                <span>
                  <i className="an-ts-swatch" data-dashed="true" aria-hidden="true" />
                  Comparison period
                </span>
              )}
            </div>
          </div>

          <svg
            className="an-svg-chart"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`${title} — ${activeSeries.label}`}
          >
            {[0, 0.5, 1].map(frac => {
              const y = padTop + plotH - frac * plotH;
              const tickVal = maxVal * frac;
              return (
                <g key={frac}>
                  <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#e4e4e7" strokeDasharray={frac === 0 ? undefined : '3 3'} />
                  <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#71717a">
                    {activeSeries.format === 'currency'
                      ? tickVal >= 1_000_000
                        ? `${(tickVal / 1_000_000).toFixed(1)}M`
                        : tickVal >= 1_000
                          ? `${Math.round(tickVal / 1_000)}k`
                          : Math.round(tickVal)
                      : Math.round(tickVal)}
                  </text>
                </g>
              );
            })}

            <path d={areaPath} fill={fillArea} />
            {cmpPath && <path d={cmpPath} fill="none" stroke="#919199" strokeWidth="1.5" strokeDasharray="4 4" />}
            <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />

            {points.map((pt, idx) => {
              const cx = xAt(idx);
              const cy = yAt(values[idx]);
              const showLabel = points.length <= 8 || idx === 0 || idx === points.length - 1 || idx % Math.ceil(points.length / 6) === 0;
              const isSelected = idx === inspectIdx;
              return (
                <g key={pt.key}>
                  {showLabel && (
                    <text x={cx} y={height - 8} textAnchor="middle" fontSize="10" fill="#68686f">
                      {pt.label}
                    </text>
                  )}
                  {isSelected && (
                    <line x1={cx} y1={padTop} x2={cx} y2={padTop + plotH} stroke="#a58891" strokeWidth="1" strokeDasharray="3 3" />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 4 : 2.5}
                    fill={isSelected ? '#ffffff' : strokeColor}
                    stroke={isSelected ? strokeColor : 'none'}
                    strokeWidth={isSelected ? 2 : 0}
                  />
                  <rect
                    x={cx - plotW / Math.max(2, points.length * 2)}
                    y={padTop}
                    width={plotW / Math.max(1, points.length)}
                    height={plotH}
                    fill="transparent"
                    tabIndex={0}
                    aria-label={`${pt.label}: ${formatMetricValue(values[idx], activeSeries.format)}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onFocus={() => setActiveIndex(idx)}
                  />
                </g>
              );
            })}
          </svg>

          <details className="an-a11y-table no-print">
            <summary>Accessible data table ({points.length} intervals)</summary>
            <div style={{ overflowX: 'auto', marginTop: 8 }}>
              <table className="catalog-table">
                <thead>
                  <tr>
                    <th>Interval</th>
                    <th style={{ textAlign: 'right' }}>{activeSeries.label}</th>
                    {hasComparisonLine && <th style={{ textAlign: 'right' }}>Comparison</th>}
                    <th style={{ textAlign: 'right' }}>Orders</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((pt, idx) => (
                    <tr key={pt.key}>
                      <td>{pt.startYmd === pt.endYmd ? pt.startYmd : `${pt.startYmd} – ${pt.endYmd}`}</td>
                      <td style={{ textAlign: 'right' }}>{formatMetricValue(values[idx], activeSeries.format)}</td>
                      {hasComparisonLine && (
                        <td style={{ textAlign: 'right' }}>
                          {cmpValues[idx] !== null ? formatMetricValue(cmpValues[idx], activeSeries.format) : '—'}
                        </td>
                      )}
                      <td style={{ textAlign: 'right' }}>{pt.orders}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}

export function HorizontalBarList({
  items,
  format = 'currency',
  accent = 'ink',
  emptyTitle = 'No breakdown data in period',
}: {
  items: readonly { id: string; label: string; value: number; secondary?: string }[];
  format?: MetricFormat;
  accent?: 'ink' | 'red';
  emptyTitle?: string;
}) {
  const total = items.reduce((s, i) => s + Math.max(0, i.value), 0);
  const max = Math.max(1, ...items.map(i => i.value));

  if (!items.length || total === 0) {
    return (
      <div className="an-empty">
        <strong>{emptyTitle}</strong>
        <span>Breakdown bars appear automatically when qualifying records exist in the selected window.</span>
      </div>
    );
  }

  return (
    <ul className="an-hbar-list">
      {items.map(item => {
        const share = total > 0 ? (item.value / total) * 100 : 0;
        const widthPct = Math.max(2, (item.value / max) * 100);
        return (
          <li key={item.id} className="an-hbar-item">
            <div className="an-hbar-meta">
              <span className="an-hbar-label">{item.label}</span>
              <span className="an-hbar-values">
                <strong>{formatMetricValue(item.value, format)}</strong>
                <small>{item.secondary ? `${item.secondary} · ` : ''}{share.toFixed(1)}%</small>
              </span>
            </div>
            <div className="an-hbar-track" aria-hidden="true">
              <div className="an-hbar-fill" data-accent={accent === 'red' ? 'red' : undefined} style={{ width: `${widthPct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const PALETTE = ['#09090b', '#dc2626', '#52525b', '#a1a1aa', '#2563eb', '#d97706'] as const;

export function DistributionBar({
  segments,
  format = 'number',
}: {
  segments: readonly { label: string; value: number }[];
  format?: MetricFormat;
}) {
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.value), 0);
  if (total <= 0) {
    return (
      <div className="an-empty">
        <strong>No distribution data</strong>
        <span>Values are zero for this selection.</span>
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="an-dist-strip" aria-hidden="true">
        {segments.filter(s => s.value > 0).map((seg, i) => (
          <span
            key={seg.label}
            style={{
              flexGrow: seg.value,
              background: PALETTE[i % PALETTE.length],
            }}
          />
        ))}
      </div>
      <ul className="an-dist-legend">
        {segments.map((seg, i) => (
          <li key={seg.label}>
            <span>
              <i className="an-dist-dot" style={{ background: PALETTE[i % PALETTE.length] }} aria-hidden="true" />
              {seg.label}
            </span>
            <strong>
              {formatMetricValue(seg.value, format)} ({total > 0 ? `${((seg.value / total) * 100).toFixed(0)}%` : '0%'})
            </strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CohortHeatmap({
  cohorts,
}: {
  cohorts: readonly { cohortMonth: string; size: number; m0Pct: number; m1Pct: number; m2Pct: number; m3Pct: number }[];
}) {
  if (!cohorts.length) {
    return (
      <div className="an-empty">
        <strong>Insufficient cohort history</strong>
        <span>Monthly customer retention cohorts populate once recognized orders span one or more calendar months.</span>
      </div>
    );
  }

  const cellBg = (pct: number) => {
    if (pct <= 0) return 'transparent';
    const alpha = Math.min(0.22, 0.04 + (pct / 100) * 0.22);
    return `rgba(220, 38, 38, ${alpha.toFixed(2)})`;
  };

  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="an-cohort-table">
        <thead>
          <tr>
            <th>First-order cohort</th>
            <th>New buyers</th>
            <th>M0</th>
            <th>M+1</th>
            <th>M+2</th>
            <th>M+3</th>
          </tr>
        </thead>
        <tbody>
          {cohorts.map(c => (
            <tr key={c.cohortMonth}>
              <td>{c.cohortMonth}</td>
              <td>{c.size}</td>
              <td style={{ background: 'rgba(9,9,11,0.04)' }}>{c.m0Pct.toFixed(0)}%</td>
              <td style={{ background: cellBg(c.m1Pct) }}>{c.m1Pct.toFixed(1)}%</td>
              <td style={{ background: cellBg(c.m2Pct) }}>{c.m2Pct.toFixed(1)}%</td>
              <td style={{ background: cellBg(c.m3Pct) }}>{c.m3Pct.toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PrintReportHeader({
  title,
  periodLabel,
  generatedAt,
}: {
  title: string;
  periodLabel: string;
  generatedAt: string;
}) {
  return (
    <header className="print-only-header">
      <div>
        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          JerseyTZ · Management & Financial Reporting
        </div>
        <h1 style={{ margin: '4px 0 0', fontSize: 18 }}>{title}</h1>
        <div style={{ fontSize: 11, color: '#52525b' }}>Reporting period: {periodLabel}</div>
      </div>
      <div style={{ textAlign: 'right', fontSize: 10.5, color: '#52525b' }}>
        <div>Currency: TZS</div>
        <div>Timezone: {ANALYTICS_TIMEZONE}</div>
        <div>Generated: {generatedAt.slice(0, 19).replace('T', ' ')} UTC</div>
      </div>
    </header>
  );
}

export function AnalyticsDrilldownDrawer({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="an-drawer-backdrop no-print" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="an-drawer" onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, borderBottom: '1px solid var(--admin-line)', paddingBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{title}</h2>
            {subtitle && <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--admin-secondary)' }}>{subtitle}</p>}
          </div>
          <button type="button" className="catalog-btn" onClick={onClose} aria-label="Close detail panel">
            <X size={14} /> Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
