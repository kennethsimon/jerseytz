'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDownToLine, Ellipsis, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { formatPrice } from '../../lib/commerce';
import type { OrdersState } from '../../lib/orders/model';
import {
  computeCustomerStats,
  customerDisplayName,
  customerOrdersFor,
  customerStatuses,
  customerTypes,
  HIGH_VALUE_THRESHOLD_TZS,
  INACTIVE_DAYS_THRESHOLD,
  type CustomerRecord,
  type CustomersState,
} from '../../lib/customers/model';
import { exportCustomersCsv } from '../../lib/customers/operations';
import { ConfirmDialog, Field, PageHeading } from '../catalogue/Controls';
import { downloadText } from '../inventory/InventoryShell';
import { CustomersSubnav, CustomerStatusBadge, useCustomersMutation } from './CustomersShell';

const formatDate = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeZone: 'Africa/Dar_es_Salaam' });
type Tab = 'all' | 'new' | 'returning' | 'high-value' | 'inactive';

export function CustomersDirectory({ initialCustomers, initialOrders }: {
  initialCustomers: CustomersState;
  initialOrders: OrdersState;
}) {
  const { state, pending, feedback, mutate } = useCustomersMutation(initialCustomers);
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState({ type: '', status: '', region: '', tag: '', consent: '', minSpent: '' });
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkTagMode, setBulkTagMode] = useState<'add' | 'remove'>();
  const [bulkTags, setBulkTags] = useState('');
  const [archiveTarget, setArchiveTarget] = useState<CustomerRecord>();

  const nowMs = Date.now();
  const openTickets = state.tickets.filter(t => ['open', 'in-progress', 'awaiting-customer'].includes(t.status)).length;
  const enriched = state.customers.map(c => {
    const stats = computeCustomerStats(c, initialOrders.orders, initialOrders.returns);
    const mine = customerOrdersFor(c, initialOrders.orders);
    const region = c.addresses.find(a => a.isDefault)?.region || mine[0]?.address.region || '';
    const daysSinceLast = stats.lastOrderDate ? Math.floor((nowMs - Date.parse(stats.lastOrderDate)) / 86_400_000) : 9999;
    const isNew = (nowMs - Date.parse(c.createdAt)) <= 30 * 86_400_000;
    const hasMarketing = c.consent.announcements || c.consent.promotions || c.consent.newReleases || c.consent.marketingEmail || c.consent.marketingSms;
    return { customer: c, stats, mine, region, daysSinceLast, isNew, hasMarketing };
  });

  const nonArchived = enriched.filter(e => e.customer.status !== 'archived' || filters.status === 'archived');
  const counts = {
    all: nonArchived.length,
    new: nonArchived.filter(e => e.isNew).length,
    returning: nonArchived.filter(e => e.stats.totalOrders >= 2).length,
    highValue: nonArchived.filter(e => e.stats.totalNetSpent >= HIGH_VALUE_THRESHOLD_TZS).length,
    inactive: nonArchived.filter(e => e.daysSinceLast >= INACTIVE_DAYS_THRESHOLD).length,
    completed: nonArchived.filter(e => e.stats.completedOrders > 0).length,
  };

  const filtered = nonArchived.filter(e => {
    if (tab === 'new' && !e.isNew) return false;
    if (tab === 'returning' && e.stats.totalOrders < 2) return false;
    if (tab === 'high-value' && e.stats.totalNetSpent < HIGH_VALUE_THRESHOLD_TZS) return false;
    if (tab === 'inactive' && e.daysSinceLast < INACTIVE_DAYS_THRESHOLD) return false;
    if (filters.type && e.customer.type !== filters.type) return false;
    if (filters.status && e.customer.status !== filters.status) return false;
    if (filters.region && !e.region.toLowerCase().includes(filters.region.toLowerCase())) return false;
    if (filters.tag && !e.customer.tags.some(t => t.toLowerCase().includes(filters.tag.toLowerCase()))) return false;
    if (filters.consent === 'yes' && !e.hasMarketing) return false;
    if (filters.consent === 'no' && e.hasMarketing) return false;
    if (filters.minSpent && e.stats.totalNetSpent < Number(filters.minSpent)) return false;
    if (query.trim()) {
      const hay = [
        customerDisplayName(e.customer), e.customer.reference, e.customer.phone, e.customer.email,
        ...e.mine.map(o => o.reference),
      ].join(' ').toLowerCase();
      if (!hay.includes(query.trim().toLowerCase())) return false;
    }
    return true;
  });

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const shown = filtered.slice((current - 1) * pageSize, current * pageSize);
  const validSelected = selected.filter(id => filtered.some(e => e.customer.id === id));
  const activeChips = Object.entries(filters).filter(([, v]) => v);

  function clear() {
    setFilters({ type: '', status: '', region: '', tag: '', consent: '', minSpent: '' });
    setQuery('');
    setTab('all');
    setPage(1);
  }

  return <div className="catalog-listing crm-workspace">
    <PageHeading
      title="Customers"
      description="Manage customer relationships, purchase history and preferences."
      actions={<>
        <button type="button" className="catalog-button" disabled={!filtered.length}
          onClick={() => downloadText('jerseytz-customers.csv', exportCustomersCsv(filtered.map(e => e.customer), initialOrders.orders, initialOrders.returns))}>
          <ArrowDownToLine size={15} />Export customers
        </button>
        <Link className="catalog-button catalog-primary" href="/admin/customers/new"><Plus size={16} />Create customer</Link>
      </>}
    />
    <CustomersSubnav openTicketsCount={openTickets} />
    {feedback}

    <dl className="inv-summary" aria-label="Customer summary">
      <div className="inv-stat"><dt>Total customers</dt><dd>{counts.all}</dd><small>Active directory</small></div>
      <div className="inv-stat"><dt>New customers</dt><dd>{counts.new}</dd><small>Last 30 days</small></div>
      <div className="inv-stat"><dt>Returning customers</dt><dd>{counts.returning}</dd><small>2+ orders</small></div>
      <div className="inv-stat"><dt>With completed orders</dt><dd>{counts.completed}</dd><small>Delivered / completed</small></div>
    </dl>

    <section className="admin-panel catalog-table-panel" aria-busy={pending}>
      <div className="catalog-tabs" role="group" aria-label="Customer segments">
        {([
          ['all', 'All customers', counts.all],
          ['new', 'New (30d)', counts.new],
          ['returning', 'Returning (2+)', counts.returning],
          ['high-value', `High-value (≥${(HIGH_VALUE_THRESHOLD_TZS / 1000).toFixed(0)}k)`, counts.highValue],
          ['inactive', `Inactive (${INACTIVE_DAYS_THRESHOLD}d+)`, counts.inactive],
        ] as const).map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setPage(1); setSelected([]); }}>
            {label}<span>{count}</span>
          </button>
        ))}
      </div>

      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search customers" value={query} placeholder="Search name, phone, email, customer ref or order ref" onChange={e => { setQuery(e.target.value); setPage(1); }} />
        </label>
        <button type="button" className="catalog-button" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
          <SlidersHorizontal size={15} />Filters{activeChips.length > 0 && ` · ${activeChips.length}`}
        </button>
      </div>

      {showFilters && <div className="catalog-filters">
        <Field label="Customer type"><select value={filters.type} onChange={e => setFilters(p => ({ ...p, type: e.target.value }))}>
          <option value="">All</option>{customerTypes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Status"><select value={filters.status} onChange={e => setFilters(p => ({ ...p, status: e.target.value }))}>
          <option value="">Active &amp; inactive</option>{customerStatuses.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Region"><input value={filters.region} placeholder="e.g. Dar es Salaam" onChange={e => setFilters(p => ({ ...p, region: e.target.value }))} /></Field>
        <Field label="Tag"><input value={filters.tag} placeholder="e.g. Collector" onChange={e => setFilters(p => ({ ...p, tag: e.target.value }))} /></Field>
        <Field label="Marketing consent"><select value={filters.consent} onChange={e => setFilters(p => ({ ...p, consent: e.target.value }))}>
          <option value="">All</option><option value="yes">Opted in</option><option value="no">Not opted in</option>
        </select></Field>
        <Field label="Min net spent (TZS)"><input type="number" min="0" value={filters.minSpent} onChange={e => setFilters(p => ({ ...p, minSpent: e.target.value }))} /></Field>
      </div>}

      {activeChips.length > 0 && <div className="catalog-chips">
        {activeChips.map(([k, v]) => <button key={k} type="button" onClick={() => setFilters(p => ({ ...p, [k]: '' }))}>{k} · {v}<X size={13} /></button>)}
        <button type="button" className="catalog-link" onClick={clear}>Clear all</button>
      </div>}

      {validSelected.length > 0 && <div className="catalog-bulk">
        <strong>{validSelected.length} selected</strong>
        <button type="button" className="catalog-button" onClick={() => { setBulkTags(''); setBulkTagMode('add'); }}>Add tags</button>
        <button type="button" className="catalog-button" onClick={() => { setBulkTags(''); setBulkTagMode('remove'); }}>Remove tags</button>
        <button type="button" className="catalog-button" onClick={() => downloadText('jerseytz-customers-selected.csv', exportCustomersCsv(state.customers.filter(c => validSelected.includes(c.id)), initialOrders.orders, initialOrders.returns))}>Export selected</button>
        <button type="button" className="catalog-link" onClick={() => setSelected([])}>Clear</button>
      </div>}

      {shown.length ? <div className="admin-table-scroll catalog-scroll" role="region" aria-label="Customer directory, scrollable table" tabIndex={0}>
        <table className="admin-table catalog-table">
          <thead><tr>
            <th><input type="checkbox" aria-label="Select visible customers" checked={shown.every(e => validSelected.includes(e.customer.id))}
              onChange={e => setSelected(e.target.checked ? shown.map(r => r.customer.id) : [])} /></th>
            <th>Customer</th><th>Contact</th><th>Location</th><th className="inv-num">Orders</th>
            <th className="inv-num">Net spent</th><th>Last order</th><th>Status</th><th><span className="admin-sr-only">Actions</span></th>
          </tr></thead>
          <tbody>
            {shown.map(({ customer, stats, region }) => <tr key={customer.id} data-selected={validSelected.includes(customer.id) || undefined}>
              <td><input type="checkbox" aria-label={`Select ${customerDisplayName(customer)}`} checked={validSelected.includes(customer.id)}
                onChange={e => setSelected(p => e.target.checked ? [...p, customer.id] : p.filter(id => id !== customer.id))} /></td>
              <th scope="row"><Link className="catalog-link" href={`/admin/customers/${customer.id}`}>{customerDisplayName(customer)}</Link><br /><small className="catalog-muted">{customer.reference} · {customer.type}</small></th>
              <td>{customer.phone || '—'}<br /><small className="catalog-muted">{customer.email || 'No email'}</small></td>
              <td>{region || '—'}</td>
              <td className="inv-num">{stats.totalOrders}</td>
              <td className="inv-num"><strong>{formatPrice(stats.totalNetSpent)}</strong></td>
              <td>{stats.lastOrderDate ? formatDate.format(new Date(stats.lastOrderDate)) : '—'}</td>
              <td><CustomerStatusBadge status={customer.status} /></td>
              <td>
                <details className="catalog-row-menu" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
                  <summary aria-label={`Actions for ${customerDisplayName(customer)}`}><Ellipsis size={18} /></summary>
                  <div className="catalog-menu-items">
                    <Link href={`/admin/customers/${customer.id}`}>View customer</Link>
                    <Link href={`/admin/customers/${customer.id}/edit`}>Edit customer</Link>
                    <Link href={`/admin/orders/new?customer=${customer.id}`}>Create order</Link>
                    <Link href={`/admin/support/new?customer=${customer.id}`}>Create support ticket</Link>
                    {customer.status !== 'archived' && <button type="button" className="catalog-text-danger" onClick={() => setArchiveTarget(customer)}>Archive customer</button>}
                  </div>
                </details>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>{state.customers.length ? 'No matching customers' : 'No customer records yet'}</strong>
        <p>{state.customers.length ? 'Adjust your search or filters.' : 'Create a customer contact to track orders, preferences, and support conversations.'}</p>
        {state.customers.length ? <button type="button" className="catalog-button" onClick={clear}>Clear filters</button>
          : <Link className="catalog-button catalog-primary" href="/admin/customers/new">Create customer</Link>}
      </div>}

      <footer className="catalog-pagination">
        <span>{filtered.length ? `${(current - 1) * pageSize + 1}–${Math.min(current * pageSize, filtered.length)} of ${filtered.length}` : '0 customers'}</span>
        <label>Rows per page <select value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>
          {[10, 15, 25, 50].map(n => <option key={n}>{n}</option>)}
        </select></label>
        <div className="catalog-actions">
          <button type="button" className="catalog-button" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
          <button type="button" className="catalog-button" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
        </div>
      </footer>
    </section>

    {bulkTagMode && <ConfirmDialog
      title={bulkTagMode === 'add' ? 'Add tags to selected customers' : 'Remove tags from selected customers'}
      action="Apply tags"
      cancel={() => setBulkTagMode(undefined)}
      confirm={async () => {
        const res = await mutate('customer-tags', { customerIds: validSelected, mode: bulkTagMode, tags: bulkTags.split(',') }, 'Customer tags updated.');
        if (res.ok) { setBulkTagMode(undefined); setSelected([]); }
      }}
      pending={pending}
    >
      <Field label="Tags (comma-separated)"><input value={bulkTags} placeholder="e.g. Returning customer, Football collector" onChange={e => setBulkTags(e.target.value)} /></Field>
    </ConfirmDialog>}

    {archiveTarget && <ConfirmDialog
      title={`Archive ${customerDisplayName(archiveTarget)}?`}
      action="Archive customer"
      danger
      cancel={() => setArchiveTarget(undefined)}
      confirm={async () => {
        const res = await mutate('customer-archive', { customerId: archiveTarget.id }, 'Customer archived.');
        if (res.ok) setArchiveTarget(undefined);
      }}
      pending={pending}
    >
      <p>Customer records are archived rather than permanently deleted so historical order and financial data remain intact.</p>
    </ConfirmDialog>}
  </div>;
}
