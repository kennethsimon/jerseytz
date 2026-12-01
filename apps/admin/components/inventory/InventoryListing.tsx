'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpFromLine, ChevronDown, ChevronRight,
  Columns3, Ellipsis, Layers, PackagePlus, Search, SlidersHorizontal, X,
} from 'lucide-react';
import { categories, formatPrice, sizes } from '../../lib/commerce';
import type { Catalogue } from '../../lib/catalogue/model';
import {
  listVariantInventory,
  stockStatusLabels,
  summarizeInventory,
  type InventoryState,
  type StockStatus,
  type VariantInventoryRow,
} from '../../lib/inventory/model';
import { exportInventoryCsv } from '../../lib/inventory/csv';
import { Amount, Check, ConfirmDialog, Field, PageHeading, Thumbnail } from '../catalogue/Controls';
import { CsvImportModal, downloadText, InventorySubnav, StockBadge, useInventoryMutation } from './InventoryShell';

type Tab = 'all' | 'in-stock' | 'low-stock' | 'out-of-stock' | 'untracked';
type BulkKind = 'adjust' | 'threshold' | 'track-on' | 'track-off';

const defaultColumns = { location: true, onHand: true, reserved: true, unavailable: true, available: true, incoming: true, status: true };

export function InventoryListing({ initialInventory, initialCatalogue, assets }: {
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
  assets: string[];
}) {
  const params = useSearchParams();
  const { inventory, catalogue, pending, feedback, mutate } = useInventoryMutation(initialInventory, initialCatalogue);
  const [tab, setTab] = useState<Tab>(() => {
    const t = params.get('tab');
    return t === 'in-stock' || t === 'low-stock' || t === 'out-of-stock' || t === 'untracked' ? t : 'all';
  });
  const [query, setQuery] = useState('');
  const [locationId, setLocationId] = useState(() => params.get('location') ?? '');
  const [filters, setFilters] = useState<Record<string, string>>({
    category: params.get('category') ?? '',
    teamId: params.get('teamId') ?? '',
    leagueId: params.get('leagueId') ?? '',
    brandId: params.get('brandId') ?? '',
    size: params.get('size') ?? '',
    season: params.get('season') ?? '',
    status: params.get('status') ?? '',
  });
  const [showFilters, setShowFilters] = useState(Object.values(filters).some(Boolean) || !!locationId);
  const [grouped, setGrouped] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [cols, setCols] = useState(defaultColumns);
  const [sort, setSort] = useState<{ key: string; desc: boolean }>({ key: 'product', desc: false });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulk, setBulk] = useState<BulkKind>();
  const [bulkValue, setBulkValue] = useState<number | null>(0);
  const [bulkReason, setBulkReason] = useState<'new-stock' | 'correction'>('correction');
  const [bulkLoc, setBulkLoc] = useState(inventory.settings.defaultLocationId);
  const [thresholdTarget, setThresholdTarget] = useState<VariantInventoryRow>();
  const [thresholdVal, setThresholdVal] = useState<number | null>(4);
  const [importOpen, setImportOpen] = useState(false);

  const summary = summarizeInventory(catalogue, inventory, locationId || undefined);
  const allRows = listVariantInventory(catalogue, inventory, locationId || undefined);

  const tabCount = {
    all: allRows.length,
    'in-stock': allRows.filter(r => r.status === 'in-stock').length,
    'low-stock': allRows.filter(r => r.status === 'low-stock').length,
    'out-of-stock': allRows.filter(r => r.status === 'out-of-stock').length,
    untracked: allRows.filter(r => r.status === 'untracked' || r.status === 'unverified').length,
  };

  const teamsById = new Map(catalogue.teams.map(t => [t.id, t.name]));
  const brandsById = new Map(catalogue.brands.map(b => [b.id, b.name]));

  const filtered = allRows.filter(row => {
    if (tab === 'in-stock' && row.status !== 'in-stock') return false;
    if (tab === 'low-stock' && row.status !== 'low-stock') return false;
    if (tab === 'out-of-stock' && row.status !== 'out-of-stock') return false;
    if (tab === 'untracked' && row.status !== 'untracked' && row.status !== 'unverified') return false;
    if (filters.category && row.product.category !== filters.category) return false;
    if (filters.teamId && row.product.teamId !== filters.teamId) return false;
    if (filters.leagueId && row.leagueId !== filters.leagueId) return false;
    if (filters.brandId && row.product.brandId !== filters.brandId) return false;
    if (filters.size && row.variant.size !== filters.size) return false;
    if (filters.season && row.product.season !== filters.season) return false;
    if (filters.status && row.status !== filters.status) return false;
    if (query.trim()) {
      const haystack = [
        row.product.name, row.variant.sku, row.variant.barcode, row.variant.size,
        teamsById.get(row.product.teamId) ?? '', brandsById.get(row.product.brandId) ?? '',
      ].join(' ').toLowerCase();
      if (!query.trim().toLowerCase().split(/\s+/).every(term => haystack.includes(term))) return false;
    }
    return true;
  });

  const sorted = filtered.toSorted((a, b) => {
    const pick = (r: VariantInventoryRow): string | number => {
      switch (sort.key) {
        case 'sku': return r.variant.sku;
        case 'size': return sizes.indexOf(r.variant.size);
        case 'onHand': return r.onHand;
        case 'reserved': return r.reserved;
        case 'unavailable': return r.unavailable;
        case 'available': return r.available;
        case 'incoming': return r.incoming;
        case 'status': return r.status;
        default: return `${r.product.name} ${sizes.indexOf(r.variant.size)}`;
      }
    };
    const x = pick(a), y = pick(b);
    const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return cmp * (sort.desc ? -1 : 1);
  });

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pages);
  const shown = grouped ? sorted : sorted.slice((current - 1) * pageSize, current * pageSize);

  const groupedProducts = grouped
    ? Array.from(
        shown.reduce((map, row) => {
          const list = map.get(row.product.id) ?? [];
          list.push(row);
          map.set(row.product.id, list);
          return map;
        }, new Map<string, VariantInventoryRow[]>()),
      )
    : [];

  const activeChips = [
    ...(locationId ? [{ key: 'location', label: `Location · ${inventory.locations.find(l => l.id === locationId)?.name ?? locationId}` }] : []),
    ...Object.entries(filters).filter(([, v]) => v).map(([k, v]) => ({ key: k, label: `${k} · ${v}` })),
  ];

  const validSelected = selected.filter(id => allRows.some(r => r.variant.id === id));

  function clearAll() {
    setFilters({ category: '', teamId: '', leagueId: '', brandId: '', size: '', season: '', status: '' });
    setLocationId('');
    setQuery('');
    setTab('all');
    setSelected([]);
    setPage(1);
  }

  function toggleSort(key: string) {
    setSort(prev => ({ key, desc: prev.key === key ? !prev.desc : false }));
    setPage(1);
  }

  async function runBulk() {
    if (!bulk || !validSelected.length) return;
    if (bulk === 'adjust') {
      if (bulkValue === null || !Number.isSafeInteger(bulkValue) || bulkValue < 0) return;
      const res = await mutate('adjust', {
        idempotencyKey: crypto.randomUUID(),
        locationId: bulkLoc,
        type: 'set',
        reason: bulkReason,
        notes: 'Bulk inventory quantity update',
        lines: validSelected.map(variantId => ({ variantId, quantity: bulkValue })),
      }, `Updated on-hand stock for ${validSelected.length} variant${validSelected.length === 1 ? '' : 's'}.`);
      if (res.ok) { setSelected([]); setBulk(undefined); }
    } else if (bulk === 'threshold') {
      const res = await mutate('bulk-config', { variantIds: validSelected, lowStockThreshold: bulkValue }, 'Updated low-stock thresholds.');
      if (res.ok) { setSelected([]); setBulk(undefined); }
    } else if (bulk === 'track-on' || bulk === 'track-off') {
      const res = await mutate('bulk-config', { variantIds: validSelected, tracked: bulk === 'track-on' },
        bulk === 'track-on' ? 'Enabled inventory tracking.' : 'Disabled inventory tracking.');
      if (res.ok) { setSelected([]); setBulk(undefined); }
    }
  }

  async function saveThreshold() {
    if (!thresholdTarget) return;
    const res = await mutate('bulk-config', {
      variantIds: [thresholdTarget.variant.id],
      lowStockThreshold: thresholdVal,
    }, `Updated threshold for ${thresholdTarget.variant.sku}.`);
    if (res.ok) setThresholdTarget(undefined);
  }

  const locationLabel = (row: VariantInventoryRow) => {
    if (locationId) return inventory.locations.find(l => l.id === locationId)?.name ?? '—';
    const activeLocs = row.locationBreakdown.filter(b => b.balance.onHand > 0 || b.balance.incoming > 0);
    if (activeLocs.length === 1) return activeLocs[0].location.name;
    if (activeLocs.length > 1) return `${activeLocs.length} locations`;
    return inventory.locations.find(l => l.id === row.config.primaryLocationId)?.name ?? 'Default';
  };

  const sortBtn = (label: string, key: string) => (
    <button type="button" onClick={() => toggleSort(key)}>
      {label}{sort.key === key ? (sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />) : null}
    </button>
  );

  const seasons = [...new Set(catalogue.products.map(p => p.season).filter(Boolean))].sort().reverse();

  return <div className="catalog-listing">
    <PageHeading
      title="Inventory"
      description="Track stock availability, manage adjustments and monitor your jersey inventory."
      actions={<>
        <Link className="catalog-button" href="/admin/inventory/adjustments/new?type=receive"><PackagePlus size={15} />Receive stock</Link>
        <button type="button" className="catalog-button" disabled={!sorted.length} onClick={() => downloadText('jerseytz-inventory.csv', exportInventoryCsv(sorted))}>
          <ArrowDownToLine size={15} />Export inventory
        </button>
        <details className="catalog-row-menu">
          <summary className="catalog-button" style={{ width: 'auto', padding: '5px 10px' }} aria-label="More inventory actions">More actions</summary>
          <div className="catalog-menu-items">
            <button type="button" onClick={() => setImportOpen(true)}><ArrowUpFromLine size={13} style={{ display: 'inline', marginRight: 6 }} />Import CSV</button>
            <Link href="/admin/inventory/stock-counts/new">Start stock count</Link>
            <Link href="/admin/inventory/locations">Transfer stock</Link>
            <Link href="/admin/inventory/settings">Inventory settings</Link>
          </div>
        </details>
        <Link className="catalog-button catalog-primary" href="/admin/inventory/adjustments/new">Adjust stock</Link>
      </>}
    />
    <InventorySubnav lowStockCount={summary.lowStockCount + summary.outOfStockCount} />
    {feedback}
    {!summary.hasVerifiedStock && <div className="admin-preview-banner">
      <span className="admin-preview-badge"><i aria-hidden="true" />Unverified stock</span>
      <p>Sample storefront products have unverified stock until initialized via <Link href="/admin/inventory/adjustments/new?type=receive" className="catalog-link">Receive stock</Link> or <Link href="/admin/inventory/settings" className="catalog-link">Inventory settings</Link>.</p>
    </div>}

    <dl className="inv-summary" aria-label="Inventory summary">
      <div className="inv-stat"><dt>Units on hand</dt><dd>{summary.hasVerifiedStock ? summary.totalOnHand.toLocaleString('en-TZ') : '—'}</dd><dd className="inv-stat-sub"><small>{summary.trackedVariants} tracked variants</small></dd></div>
      <div className="inv-stat"><dt>Available units</dt><dd>{summary.hasVerifiedStock ? summary.availableUnits.toLocaleString('en-TZ') : '—'}</dd><dd className="inv-stat-sub"><small>Sellable stock</small></dd></div>
      <div className="inv-stat"><dt>Reserved units</dt><dd>{summary.reservedUnits}</dd><dd className="inv-stat-sub"><small>Pending fulfillment</small></dd></div>
      <div className="inv-stat"><dt>Low-stock variants</dt><dd>{summary.lowStockCount}</dd><dd className="inv-stat-sub"><small><Link href="/admin/inventory/low-stock" className="catalog-link">Review replenishment</Link></small></dd></div>
      <div className="inv-stat"><dt>Out-of-stock variants</dt><dd>{summary.outOfStockCount}</dd><dd className="inv-stat-sub"><small>Zero available</small></dd></div>
      <div className="inv-stat">
        <dt>Inventory cost value</dt>
        <dd>{summary.valuedVariants > 0 ? formatPrice(summary.costValue) : '—'}</dd>
        <dd className="inv-stat-sub"><small>{summary.valuedVariants === 0 ? 'Add product cost to calculate' : summary.costComplete ? 'Complete valuation' : `Partial (${summary.valuedVariants} variants with cost)`}</small></dd>
      </div>
    </dl>

    <section className="admin-panel catalog-table-panel" aria-label="Inventory table" aria-busy={pending}>
      <div className="catalog-tabs" role="group" aria-label="Inventory status tabs">
        {([
          ['all', 'All inventory', tabCount.all],
          ['in-stock', 'In stock', tabCount['in-stock']],
          ['low-stock', 'Low stock', tabCount['low-stock']],
          ['out-of-stock', 'Out of stock', tabCount['out-of-stock']],
          ['untracked', 'Untracked', tabCount.untracked],
        ] as const).map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setPage(1); setSelected([]); }}>
            {label}<span>{count}</span>
          </button>
        ))}
      </div>

      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} aria-hidden="true" />
          <span className="admin-sr-only">Search inventory</span>
          <input type="search" value={query} placeholder="Search product, SKU, barcode, team or brand" onChange={e => { setQuery(e.target.value); setPage(1); }} />
        </label>
        <div className="catalog-actions">
          <button type="button" className="catalog-button" aria-pressed={grouped} onClick={() => setGrouped(!grouped)}>
            <Layers size={15} />{grouped ? 'Grouped by product' : 'Group by product'}
          </button>
          <details className="inv-col-menu">
            <summary className="catalog-button"><Columns3 size={15} />Columns</summary>
            <div className="inv-col-popover">
              {([
                ['location', 'Location'], ['onHand', 'On hand'], ['reserved', 'Reserved'],
                ['unavailable', 'Unavailable'], ['available', 'Available'], ['incoming', 'Incoming'], ['status', 'Stock status'],
              ] as const).map(([key, label]) => (
                <Check key={key} label={label} checked={cols[key]} onChange={v => setCols(prev => ({ ...prev, [key]: v }))} />
              ))}
            </div>
          </details>
          <button type="button" className="catalog-button" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
            <SlidersHorizontal size={15} />Filters{activeChips.length > 0 && ` · ${activeChips.length}`}
          </button>
        </div>
      </div>

      {showFilters && <div className="catalog-filters">
        <Field label="Location"><select value={locationId} onChange={e => { setLocationId(e.target.value); setPage(1); }}>
          <option value="">All locations</option>
          {inventory.locations.map(loc => <option key={loc.id} value={loc.id}>{loc.name}</option>)}
        </select></Field>
        <Field label="Category"><select value={filters.category} onChange={e => { setFilters(p => ({ ...p, category: e.target.value })); setPage(1); }}>
          <option value="">All</option>{categories.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></Field>
        <Field label="Team"><select value={filters.teamId} onChange={e => { setFilters(p => ({ ...p, teamId: e.target.value })); setPage(1); }}>
          <option value="">All</option>{catalogue.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select></Field>
        <Field label="League"><select value={filters.leagueId} onChange={e => { setFilters(p => ({ ...p, leagueId: e.target.value })); setPage(1); }}>
          <option value="">All</option>{catalogue.leagues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select></Field>
        <Field label="Brand"><select value={filters.brandId} onChange={e => { setFilters(p => ({ ...p, brandId: e.target.value })); setPage(1); }}>
          <option value="">All</option>{catalogue.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select></Field>
        <Field label="Size"><select value={filters.size} onChange={e => { setFilters(p => ({ ...p, size: e.target.value })); setPage(1); }}>
          <option value="">All</option>{sizes.map(s => <option key={s} value={s}>{s}</option>)}
        </select></Field>
        <Field label="Season"><select value={filters.season} onChange={e => { setFilters(p => ({ ...p, season: e.target.value })); setPage(1); }}>
          <option value="">All</option>{seasons.map(s => <option key={s} value={s}>{s}</option>)}
        </select></Field>
        <Field label="Stock status"><select value={filters.status} onChange={e => { setFilters(p => ({ ...p, status: e.target.value })); setPage(1); }}>
          <option value="">All</option>{(Object.entries(stockStatusLabels) as [StockStatus, string][]).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
      </div>}

      {activeChips.length > 0 && <div className="catalog-chips" aria-label="Active filters">
        {activeChips.map(chip => <button key={chip.key} type="button" onClick={() => {
          if (chip.key === 'location') setLocationId('');
          else setFilters(p => ({ ...p, [chip.key]: '' }));
        }}>{chip.label}<X size={13} /></button>)}
        <button type="button" className="catalog-link" onClick={clearAll}>Clear all</button>
      </div>}

      {validSelected.length > 0 && <div className="catalog-bulk">
        <strong>{validSelected.length} selected</strong>
        {validSelected.length < filtered.length && <button type="button" className="catalog-button" onClick={() => setSelected(filtered.map(r => r.variant.id))}>Select all {filtered.length}</button>}
        <button type="button" className="catalog-link" onClick={() => setSelected([])}>Clear selection</button>
        <button type="button" className="catalog-button" onClick={() => { setBulkValue(0); setBulk('adjust'); }}>Adjust quantities</button>
        <button type="button" className="catalog-button" onClick={() => { setBulkValue(inventory.settings.defaultLowStockThreshold); setBulk('threshold'); }}>Update thresholds</button>
        <button type="button" className="catalog-button" onClick={() => setBulk('track-on')}>Enable tracking</button>
        <button type="button" className="catalog-button" onClick={() => setBulk('track-off')}>Disable tracking</button>
        <button type="button" className="catalog-button" onClick={() => downloadText('jerseytz-inventory-selected.csv', exportInventoryCsv(allRows.filter(r => validSelected.includes(r.variant.id))))}>Export selected</button>
      </div>}

      {shown.length ? <div className="admin-table-scroll catalog-scroll" tabIndex={0} role="region" aria-label="Inventory table">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th scope="col"><input type="checkbox" aria-label="Select visible variants"
              checked={shown.length > 0 && shown.every(r => validSelected.includes(r.variant.id))}
              onChange={e => setSelected(prev => e.target.checked
                ? [...new Set([...prev, ...shown.map(r => r.variant.id)])]
                : prev.filter(id => !shown.some(r => r.variant.id === id)))} /></th>
            <th scope="col">{sortBtn('Product', 'product')}</th>
            <th scope="col">{sortBtn('Size', 'size')}</th>
            <th scope="col">{sortBtn('SKU', 'sku')}</th>
            {cols.location && <th scope="col">Location</th>}
            {cols.onHand && <th scope="col" className="inv-num">{sortBtn('On hand', 'onHand')}</th>}
            {cols.reserved && <th scope="col" className="inv-num">{sortBtn('Reserved', 'reserved')}</th>}
            {cols.unavailable && <th scope="col" className="inv-num">{sortBtn('Unavailable', 'unavailable')}</th>}
            {cols.available && <th scope="col" className="inv-num">{sortBtn('Available', 'available')}</th>}
            {cols.incoming && <th scope="col" className="inv-num">{sortBtn('Incoming', 'incoming')}</th>}
            {cols.status && <th scope="col">{sortBtn('Status', 'status')}</th>}
            <th scope="col"><span className="admin-sr-only">Actions</span></th>
          </tr></thead>
          <tbody>
            {grouped ? groupedProducts.map(([productId, groupRows]) => {
              const product = groupRows[0].product;
              const isOpen = expanded[productId] ?? true;
              const groupOnHand = groupRows.reduce((s, r) => s + (r.tracked ? r.onHand : 0), 0);
              const groupAvail = groupRows.reduce((s, r) => s + (r.tracked ? r.available : 0), 0);
              return <Fragment key={productId}>
                <tr className="inv-group-row">
                  <td />
                  <th scope="row" colSpan={3}>
                    <button type="button" className="inv-group-toggle" aria-expanded={isOpen} onClick={() => setExpanded(p => ({ ...p, [productId]: !isOpen }))}>
                      {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      <Thumbnail media={product.media[0]} assets={assets} />
                      <span>{product.name} <small className="catalog-muted">({groupRows.length} sizes)</small></span>
                    </button>
                  </th>
                  {cols.location && <td className="catalog-muted">—</td>}
                  {cols.onHand && <td className="inv-num">{groupOnHand}</td>}
                  {cols.reserved && <td className="inv-num">{groupRows.reduce((s, r) => s + r.reserved, 0)}</td>}
                  {cols.unavailable && <td className="inv-num">{groupRows.reduce((s, r) => s + r.unavailable, 0)}</td>}
                  {cols.available && <td className="inv-num">{groupAvail}</td>}
                  {cols.incoming && <td className="inv-num">{groupRows.reduce((s, r) => s + r.incoming, 0)}</td>}
                  {cols.status && <td />}
                  <td />
                </tr>
                {isOpen && groupRows.map(row => <VariantRow key={row.variant.id} row={row} assets={assets} cols={cols} indent
                  locationName={locationLabel(row)} checked={validSelected.includes(row.variant.id)}
                  onToggle={c => setSelected(p => c ? [...p, row.variant.id] : p.filter(id => id !== row.variant.id))}
                  onEditThreshold={() => { setThresholdTarget(row); setThresholdVal(row.threshold ?? inventory.settings.defaultLowStockThreshold); }} />)}
              </Fragment>;
            }) : shown.map(row => <VariantRow key={row.variant.id} row={row} assets={assets} cols={cols}
              locationName={locationLabel(row)} checked={validSelected.includes(row.variant.id)}
              onToggle={c => setSelected(p => c ? [...p, row.variant.id] : p.filter(id => id !== row.variant.id))}
              onEditThreshold={() => { setThresholdTarget(row); setThresholdVal(row.threshold ?? inventory.settings.defaultLowStockThreshold); }} />)}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No matching inventory variants</strong>
        <p>Adjust your search or filters to view other variants.</p>
        <button type="button" className="catalog-button" onClick={clearAll}>Clear search and filters</button>
      </div>}

      {!grouped && <footer className="catalog-pagination">
        <span>{sorted.length ? `${(current - 1) * pageSize + 1}–${Math.min(current * pageSize, sorted.length)} of ${sorted.length}` : '0 results'}</span>
        <label>Rows per page <select value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>
          {[10, 15, 25, 50].map(n => <option key={n}>{n}</option>)}
        </select></label>
        <div className="catalog-actions">
          <button type="button" className="catalog-button" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
          <button type="button" className="catalog-button" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
        </div>
      </footer>}
    </section>

    {bulk && <ConfirmDialog
      title={bulk === 'adjust' ? 'Bulk set on-hand quantity' : bulk === 'threshold' ? 'Update low-stock threshold' : bulk === 'track-on' ? 'Enable inventory tracking' : 'Disable inventory tracking'}
      action="Apply changes"
      cancel={() => setBulk(undefined)}
      confirm={() => void runBulk()}
      pending={pending}
    >
      <p>This will affect <strong>{validSelected.length}</strong> selected variant{validSelected.length === 1 ? '' : 's'}.</p>
      {bulk === 'adjust' && <>
        <Field label="Location"><select value={bulkLoc} onChange={e => setBulkLoc(e.target.value)}>
          {inventory.locations.filter(l => l.active).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select></Field>
        <Amount label="Physical on-hand quantity" value={bulkValue} onChange={setBulkValue} />
        <Field label="Reason"><select value={bulkReason} onChange={e => setBulkReason(e.target.value as 'new-stock' | 'correction')}>
          <option value="correction">Inventory correction</option>
          <option value="new-stock">New stock received</option>
        </select></Field>
      </>}
      {bulk === 'threshold' && <Amount label="Low-stock threshold" value={bulkValue} onChange={setBulkValue} optional />}
    </ConfirmDialog>}

    {thresholdTarget && <ConfirmDialog
      title={`Low-stock threshold · ${thresholdTarget.variant.sku}`}
      action="Save threshold"
      cancel={() => setThresholdTarget(undefined)}
      confirm={() => void saveThreshold()}
      pending={pending}
    >
      <Amount label="Low-stock threshold (units)" value={thresholdVal} onChange={setThresholdVal} optional />
      <p className="catalog-muted">Leave blank to clear the threshold for this variant.</p>
    </ConfirmDialog>}

    {importOpen && <CsvImportModal
      catalogue={catalogue}
      inventory={inventory}
      pending={pending}
      onClose={() => setImportOpen(false)}
      onApply={async groups => {
        const res = await mutate('csv-import', { groups, reference: 'CSV-IMPORT' }, 'Imported CSV inventory quantities.');
        if (res.ok) setImportOpen(false);
      }}
    />}
  </div>;
}

function VariantRow({ row, assets, cols, indent, locationName, checked, onToggle, onEditThreshold }: {
  row: VariantInventoryRow;
  assets: string[];
  cols: typeof defaultColumns;
  indent?: boolean;
  locationName: string;
  checked: boolean;
  onToggle: (checked: boolean) => void;
  onEditThreshold: () => void;
}) {
  return <tr data-selected={checked || undefined}>
    <td><input type="checkbox" aria-label={`Select ${row.variant.sku}`} checked={checked} onChange={e => onToggle(e.target.checked)} /></td>
    <th scope="row" className={indent ? 'inv-indent' : undefined}>
      <Link className="catalog-row-name" href={`/admin/inventory/${encodeURIComponent(row.variant.id)}`}>
        {!indent && <Thumbnail media={row.product.media[0]} assets={assets} />}
        <span><strong>{row.product.name}</strong><small>{row.product.season} · {row.product.edition}</small></span>
      </Link>
    </th>
    <td>{row.variant.size}</td>
    <td><code>{row.variant.sku}</code></td>
    {cols.location && <td>{locationName}</td>}
    {cols.onHand && <td className="inv-num">{row.tracked && row.verified ? row.onHand : '—'}</td>}
    {cols.reserved && <td className="inv-num">{row.tracked && row.verified ? row.reserved : '—'}</td>}
    {cols.unavailable && <td className="inv-num">{row.tracked && row.verified ? row.unavailable : '—'}</td>}
    {cols.available && <td className="inv-num"><strong>{row.tracked && row.verified ? row.available : '—'}</strong></td>}
    {cols.incoming && <td className="inv-num">{row.tracked && row.verified ? row.incoming : '—'}</td>}
    {cols.status && <td><StockBadge status={row.status} /></td>}
    <td>
      <details className="catalog-row-menu" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
        <summary aria-label={`Actions for ${row.variant.sku}`}><Ellipsis size={18} /></summary>
        <div className="catalog-menu-items">
          <Link href={`/admin/inventory/${encodeURIComponent(row.variant.id)}`}>View inventory details</Link>
          <Link href={`/admin/inventory/adjustments/new?variant=${encodeURIComponent(row.variant.id)}`}>Adjust stock</Link>
          <Link href={`/admin/inventory/adjustments/new?variant=${encodeURIComponent(row.variant.id)}&type=receive`}>Receive stock</Link>
          <Link href={`/admin/inventory/movements?variant=${encodeURIComponent(row.variant.id)}`}>View stock history</Link>
          <button type="button" onClick={onEditThreshold}>Edit low-stock threshold</button>
          <Link href={`/admin/products/${row.product.id}`}>Open product</Link>
        </div>
      </details>
    </td>
  </tr>;
}
