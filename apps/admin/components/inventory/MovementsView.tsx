'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowDownToLine, Search, SlidersHorizontal, X } from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import {
  adjustmentReasons,
  movementTypes,
  summarizeInventory,
  type InventoryMovement,
  type InventoryState,
} from '../../lib/inventory/model';
import { exportMovementsCsv } from '../../lib/inventory/csv';
import { Field, PageHeading } from '../catalogue/Controls';
import { DeltaMark, downloadText, Drawer, InventorySubnav } from './InventoryShell';

const typeMap = new Map<string, string>(movementTypes);
const reasonMap = new Map<string, string>(adjustmentReasons);
const formatDateTime = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' });

export function MovementsView({ initialInventory, initialCatalogue }: {
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
}) {
  const params = useSearchParams();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [productId, setProductId] = useState('');
  const [variantId, setVariantId] = useState(() => params.get('variant') ?? '');
  const [locationId, setLocationId] = useState('');
  const [reason, setReason] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showFilters, setShowFilters] = useState(!!variantId);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [active, setActive] = useState<InventoryMovement>();

  const summary = summarizeInventory(initialCatalogue, initialInventory);

  const filtered = initialInventory.movements.filter(m => {
    if (type && m.type !== type) return false;
    if (productId && m.productId !== productId) return false;
    if (variantId && m.variantId !== variantId) return false;
    if (locationId && m.locationId !== locationId) return false;
    if (reason && m.reason !== reason) return false;
    if (fromDate && m.date.slice(0, 10) < fromDate) return false;
    if (toDate && m.date.slice(0, 10) > toDate) return false;
    if (query.trim()) {
      const hay = `${m.reference} ${m.externalRef} ${m.productName} ${m.sku} ${m.size} ${m.locationName} ${m.notes}`.toLowerCase();
      if (!hay.includes(query.trim().toLowerCase())) return false;
    }
    return true;
  });

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const shown = filtered.slice((current - 1) * pageSize, current * pageSize);

  function clear() {
    setQuery(''); setType(''); setProductId(''); setVariantId(''); setLocationId(''); setReason(''); setFromDate(''); setToDate(''); setPage(1);
  }

  return <div className="inv-stack">
    <PageHeading
      title="Stock movements"
      description="Review and audit immutable changes to your inventory."
      actions={<button type="button" className="catalog-button" disabled={!filtered.length} onClick={() => downloadText('jerseytz-stock-movements.csv', exportMovementsCsv(filtered))}>
        <ArrowDownToLine size={15} />Export movements
      </button>}
    />
    <InventorySubnav lowStockCount={summary.lowStockCount + summary.outOfStockCount} />

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} aria-hidden="true" />
          <span className="admin-sr-only">Search movements</span>
          <input type="search" value={query} placeholder="Search reference, SKU, product or notes" onChange={e => { setQuery(e.target.value); setPage(1); }} />
        </label>
        <div className="catalog-actions">
          <Field label="From"><input type="date" value={fromDate} onChange={e => { setFromDate(e.target.value); setPage(1); }} /></Field>
          <Field label="To"><input type="date" value={toDate} onChange={e => { setToDate(e.target.value); setPage(1); }} /></Field>
          <button type="button" className="catalog-button" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
            <SlidersHorizontal size={15} />Filters
          </button>
        </div>
      </div>

      {showFilters && <div className="catalog-filters">
        <Field label="Movement type"><select value={type} onChange={e => { setType(e.target.value); setPage(1); }}>
          <option value="">All</option>{movementTypes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Product"><select value={productId} onChange={e => { setProductId(e.target.value); setPage(1); }}>
          <option value="">All</option>{initialCatalogue.products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></Field>
        <Field label="Location"><select value={locationId} onChange={e => { setLocationId(e.target.value); setPage(1); }}>
          <option value="">All</option>{initialInventory.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select></Field>
        <Field label="Reason"><select value={reason} onChange={e => { setReason(e.target.value); setPage(1); }}>
          <option value="">All</option>{adjustmentReasons.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        {variantId && <button type="button" className="catalog-button" onClick={() => setVariantId('')}>Variant filter <X size={13} /></button>}
        <button type="button" className="catalog-link" onClick={clear}>Clear all</button>
      </div>}

      {shown.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Reference</th><th>Date &amp; time</th><th>Product</th><th>Variant</th><th>SKU</th>
            <th>Movement type</th><th className="inv-num">Change</th><th className="inv-num">Prev. bal.</th>
            <th className="inv-num">New bal.</th><th>Location</th><th>Performed by</th><th>Reason</th>
          </tr></thead>
          <tbody>
            {shown.map(m => <tr key={m.id} onClick={() => setActive(m)} style={{ cursor: 'pointer' }}>
              <td><button type="button" className="catalog-link" onClick={() => setActive(m)}><code>{m.reference}</code></button></td>
              <td><time dateTime={m.date}>{formatDateTime.format(new Date(m.date))}</time></td>
              <th scope="row">{m.productName}</th>
              <td>{m.size}</td>
              <td><code>{m.sku}</code></td>
              <td>{typeMap.get(m.type) ?? m.type}</td>
              <td className="inv-num"><DeltaMark value={m.delta} /></td>
              <td className="inv-num">{m.previousAvailable}</td>
              <td className="inv-num">{m.newAvailable}</td>
              <td>{m.locationName}</td>
              <td>{m.performedBy}</td>
              <td>{reasonMap.get(m.reason) ?? m.reason}</td>
            </tr>)}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No stock movements found</strong>
        <p>{initialInventory.movements.length ? 'Try adjusting the date range or filters.' : 'Movements appear automatically whenever stock is received, adjusted, transferred, or counted.'}</p>
        {initialInventory.movements.length > 0 && <button type="button" className="catalog-button" onClick={clear}>Clear filters</button>}
      </div>}

      <footer className="catalog-pagination">
        <span>{filtered.length ? `${(current - 1) * pageSize + 1}–${Math.min(current * pageSize, filtered.length)} of ${filtered.length}` : '0 movements'}</span>
        <label>Rows per page <select value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>
          {[10, 20, 50].map(n => <option key={n}>{n}</option>)}
        </select></label>
        <div className="catalog-actions">
          <button type="button" className="catalog-button" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
          <button type="button" className="catalog-button" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
        </div>
      </footer>
    </section>

    {active && <Drawer title={`Movement ${active.reference}`} onClose={() => setActive(undefined)} footer={
      <Link className="catalog-button" href={`/admin/inventory/${encodeURIComponent(active.variantId)}`}>Open variant inventory</Link>
    }>
      <p className="catalog-muted">Movement records are immutable audit entries. To correct a mistake, create a new compensating adjustment.</p>
      <dl className="inv-dl">
        <div><dt>Movement reference</dt><dd><code>{active.reference}</code></dd></div>
        <div><dt>External reference</dt><dd>{active.externalRef || '—'}</dd></div>
        <div><dt>Date &amp; time</dt><dd>{formatDateTime.format(new Date(active.date))}</dd></div>
        <div><dt>Movement type</dt><dd>{typeMap.get(active.type) ?? active.type}</dd></div>
        <div><dt>Product</dt><dd>{active.productName}</dd></div>
        <div><dt>Variant / SKU</dt><dd>Size {active.size} · <code>{active.sku}</code></dd></div>
        <div><dt>Quantity change</dt><dd><DeltaMark value={active.delta} /></dd></div>
        <div><dt>Location</dt><dd>{active.locationName}</dd></div>
        <div><dt>On-hand balance</dt><dd>{active.previousOnHand} → {active.newOnHand}</dd></div>
        <div><dt>Available balance</dt><dd>{active.previousAvailable} → {active.newAvailable}</dd></div>
        <div><dt>Reason</dt><dd>{reasonMap.get(active.reason) ?? active.reason}</dd></div>
        <div><dt>Performed by</dt><dd>{active.performedBy}</dd></div>
      </dl>
      {active.notes && <div><strong style={{ fontSize: 12 }}>Notes</strong><p className="catalog-muted">{active.notes}</p></div>}
    </Drawer>}
  </div>;
}
