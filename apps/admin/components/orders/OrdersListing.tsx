'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowDown, ArrowDownToLine, ArrowUp, Columns3, Ellipsis, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { formatPrice } from '../../lib/commerce';
import type { Catalogue } from '../../lib/catalogue/model';
import type { InventoryState } from '../../lib/inventory/model';
import {
  customerFullName,
  fulfillmentStatuses,
  orderSources,
  orderStatuses,
  paymentStatuses,
  personalizationStatuses,
  summarizeOrders,
  type AdminOrder,
  type CancellationReason,
  type DraftOrder,
  type OrdersState,
} from '../../lib/orders/model';
import { exportOrdersCsv } from '../../lib/orders/operations';
import { Check, ConfirmDialog, Field, PageHeading } from '../catalogue/Controls';
import { downloadText } from '../inventory/InventoryShell';
import {
  FulfillmentStatusBadge,
  OrdersSubnav,
  PaymentStatusBadge,
  PersonalizationStatusBadge,
  sourceText,
  useOrdersMutation,
} from './OrdersShell';

const formatDate = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeZone: 'Africa/Dar_es_Salaam' });
type Tab = 'all' | 'awaiting-payment' | 'processing' | 'ready' | 'dispatched' | 'completed' | 'cancelled';

export function OrdersListing({ initialOrders, initialInventory, initialCatalogue }: {
  initialOrders: OrdersState;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
}) {
  const params = useSearchParams();
  const { orders, inventory, catalogue: _catalogue, pending, feedback, mutate } = useOrdersMutation(initialOrders, initialInventory, initialCatalogue);
  const [tab, setTab] = useState<Tab>(() => {
    const t = params.get('tab');
    return ['awaiting-payment', 'processing', 'ready', 'dispatched', 'completed', 'cancelled'].includes(t ?? '') ? (t as Tab) : 'all';
  });
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState({
    status: '', payment: '', fulfillment: '', personalization: '', source: '', region: '', district: '', locationId: '', min: '', max: '', from: '', to: '',
  });
  const [showFilters, setShowFilters] = useState(false);
  const [cols, setCols] = useState({ source: true, items: true, payment: true, fulfillment: true, personalization: true });
  const [sort, setSort] = useState<{ key: string; desc: boolean }>({ key: 'date', desc: true });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [selected, setSelected] = useState<string[]>([]);
  const [cancelTarget, setCancelTarget] = useState<AdminOrder>();
  const [cancelReason, setCancelReason] = useState<CancellationReason>('customer-request');

  const summary = summarizeOrders(orders);
  const pendingJobs = orders.jobs.filter(j => ['pending', 'in-progress', 'quality-check', 'rework-required'].includes(j.status)).length;
  const openReturns = orders.returns.filter(r => !['completed', 'rejected', 'cancelled'].includes(r.status)).length;

  const visibleOrders = orders.orders.filter(o => o.status !== 'archived' || filters.status === 'archived');

  const filtered = visibleOrders.filter(o => {
    if (tab === 'awaiting-payment' && !(o.status === 'open' && (o.paymentStatus === 'pending' || o.paymentStatus === 'under-review'))) return false;
    if (tab === 'processing' && !(o.status === 'open' && (o.fulfillmentStatus === 'unfulfilled' || o.fulfillmentStatus === 'processing' || o.fulfillmentStatus === 'partially-fulfilled'))) return false;
    if (tab === 'ready' && o.fulfillmentStatus !== 'ready-to-dispatch') return false;
    if (tab === 'dispatched' && o.fulfillmentStatus !== 'dispatched') return false;
    if (tab === 'completed' && o.status !== 'completed') return false;
    if (tab === 'cancelled' && o.status !== 'cancelled') return false;

    if (filters.status && o.status !== filters.status) return false;
    if (filters.payment && o.paymentStatus !== filters.payment) return false;
    if (filters.fulfillment && o.fulfillmentStatus !== filters.fulfillment) return false;
    if (filters.personalization && o.personalizationStatus !== filters.personalization) return false;
    if (filters.source && o.source !== filters.source) return false;
    if (filters.region && !o.address.region.toLowerCase().includes(filters.region.toLowerCase())) return false;
    if (filters.district && !o.address.district.toLowerCase().includes(filters.district.toLowerCase())) return false;
    if (filters.locationId && !o.items.some(i => i.locationId === filters.locationId)) return false;
    if (filters.min && o.total < Number(filters.min)) return false;
    if (filters.max && o.total > Number(filters.max)) return false;
    if (filters.from && o.createdAt.slice(0, 10) < filters.from) return false;
    if (filters.to && o.createdAt.slice(0, 10) > filters.to) return false;

    if (query.trim()) {
      const hay = [
        o.reference, customerFullName(o.customer), o.customer.phone, o.customer.email,
        ...o.items.flatMap(i => [i.snapshot.productName, i.snapshot.sku, i.snapshot.personalization?.name ?? '', i.snapshot.personalization?.number ?? '']),
        ...o.fulfillments.map(f => f.trackingReference),
      ].join(' ').toLowerCase();
      if (!query.trim().toLowerCase().split(/\s+/).every(term => hay.includes(term))) return false;
    }
    return true;
  });

  const sorted = filtered.toSorted((a, b) => {
    const pick = (o: AdminOrder): string | number => {
      switch (sort.key) {
        case 'reference': return o.reference;
        case 'customer': return customerFullName(o.customer);
        case 'total': return o.total;
        default: return o.createdAt;
      }
    };
    const x = pick(a), y = pick(b);
    const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return cmp * (sort.desc ? -1 : 1);
  });

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pages);
  const shown = sorted.slice((current - 1) * pageSize, current * pageSize);
  const validSelected = selected.filter(id => filtered.some(o => o.id === id));
  const activeChips = Object.entries(filters).filter(([, v]) => v);

  function clearAll() {
    setFilters({ status: '', payment: '', fulfillment: '', personalization: '', source: '', region: '', district: '', locationId: '', min: '', max: '', from: '', to: '' });
    setQuery('');
    setTab('all');
    setPage(1);
  }

  function toggleSort(key: string) {
    setSort(p => ({ key, desc: p.key === key ? !p.desc : true }));
  }

  const sortBtn = (label: string, key: string) => (
    <button type="button" onClick={() => toggleSort(key)}>
      {label}{sort.key === key ? (sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />) : null}
    </button>
  );

  return <div className="catalog-listing">
    <PageHeading
      title="Orders"
      description="Manage customer orders, payments and fulfillment."
      actions={<>
        <button type="button" className="catalog-button" disabled={!sorted.length} onClick={() => downloadText('jerseytz-orders.csv', exportOrdersCsv(sorted))}>
          <ArrowDownToLine size={15} />Export orders
        </button>
        <Link className="catalog-button catalog-primary" href="/admin/orders/new"><Plus size={16} />Create order</Link>
      </>}
    />
    <OrdersSubnav draftsCount={orders.drafts.length} pendingJobsCount={pendingJobs} openReturnsCount={openReturns} />
    {feedback}

    <dl className="inv-summary" aria-label="Order summary">
      <div className="inv-stat"><dt>Total orders</dt><dd>{summary.total}</dd><dd className="inv-stat-sub"><small>{orders.drafts.length} drafts saved</small></dd></div>
      <div className="inv-stat"><dt>Awaiting payment</dt><dd>{summary.awaitingPayment}</dd><dd className="inv-stat-sub"><small>Pending or in review</small></dd></div>
      <div className="inv-stat"><dt>Awaiting processing</dt><dd>{summary.awaitingProcessing}</dd><dd className="inv-stat-sub"><small>Unfulfilled open orders</small></dd></div>
      <div className="inv-stat"><dt>Personalization pending</dt><dd>{summary.personalizationPending}</dd><dd className="inv-stat-sub"><small>{pendingJobs} active print jobs</small></dd></div>
      <div className="inv-stat"><dt>Ready to dispatch</dt><dd>{summary.readyToDispatch}</dd><dd className="inv-stat-sub"><small>{summary.outForDelivery} out for delivery</small></dd></div>
    </dl>

    <section className="admin-panel catalog-table-panel" aria-busy={pending}>
      <div className="catalog-tabs" role="group" aria-label="Order status tabs">
        {([
          ['all', 'All orders', summary.total],
          ['awaiting-payment', 'Awaiting payment', summary.awaitingPayment],
          ['processing', 'Processing', summary.awaitingProcessing],
          ['ready', 'Ready to dispatch', summary.readyToDispatch],
          ['dispatched', 'Out for delivery', summary.outForDelivery],
          ['completed', 'Completed', summary.completed],
          ['cancelled', 'Cancelled', summary.cancelled],
        ] as const).map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setPage(1); setSelected([]); }}>
            {label}<span>{count}</span>
          </button>
        ))}
      </div>

      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={query} placeholder="Search reference, customer, phone, SKU, print name or tracking" onChange={e => { setQuery(e.target.value); setPage(1); }} />
        </label>
        <div className="catalog-actions">
          <details className="inv-col-menu">
            <summary className="catalog-button"><Columns3 size={15} />Columns</summary>
            <div className="inv-col-popover">
              {([['source', 'Order source'], ['items', 'Items'], ['payment', 'Payment'], ['fulfillment', 'Fulfillment'], ['personalization', 'Personalization']] as const).map(([k, l]) => (
                <Check key={k} label={l} checked={cols[k]} onChange={v => setCols(p => ({ ...p, [k]: v }))} />
              ))}
            </div>
          </details>
          <button type="button" className="catalog-button" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
            <SlidersHorizontal size={15} />Filters{activeChips.length > 0 && ` · ${activeChips.length}`}
          </button>
        </div>
      </div>

      {showFilters && <div className="catalog-filters">
        <Field label="Order status"><select value={filters.status} onChange={e => setFilters(p => ({ ...p, status: e.target.value }))}>
          <option value="">All</option>{orderStatuses.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Payment"><select value={filters.payment} onChange={e => setFilters(p => ({ ...p, payment: e.target.value }))}>
          <option value="">All</option>{paymentStatuses.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Fulfillment"><select value={filters.fulfillment} onChange={e => setFilters(p => ({ ...p, fulfillment: e.target.value }))}>
          <option value="">All</option>{fulfillmentStatuses.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Personalization"><select value={filters.personalization} onChange={e => setFilters(p => ({ ...p, personalization: e.target.value }))}>
          <option value="">All</option>{personalizationStatuses.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Source"><select value={filters.source} onChange={e => setFilters(p => ({ ...p, source: e.target.value }))}>
          <option value="">All</option>{orderSources.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Location"><select value={filters.locationId} onChange={e => setFilters(p => ({ ...p, locationId: e.target.value }))}>
          <option value="">All</option>{inventory.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select></Field>
        <Field label="Region"><input value={filters.region} placeholder="e.g. Dar es Salaam" onChange={e => setFilters(p => ({ ...p, region: e.target.value }))} /></Field>
        <Field label="District"><input value={filters.district} placeholder="e.g. Kinondoni" onChange={e => setFilters(p => ({ ...p, district: e.target.value }))} /></Field>
        <Field label="From date"><input type="date" value={filters.from} onChange={e => setFilters(p => ({ ...p, from: e.target.value }))} /></Field>
        <Field label="To date"><input type="date" value={filters.to} onChange={e => setFilters(p => ({ ...p, to: e.target.value }))} /></Field>
      </div>}

      {activeChips.length > 0 && <div className="catalog-chips">
        {activeChips.map(([k, v]) => <button key={k} type="button" onClick={() => setFilters(p => ({ ...p, [k]: '' }))}>{k} · {v}<X size={13} /></button>)}
        <button type="button" className="catalog-link" onClick={clearAll}>Clear all</button>
      </div>}

      {validSelected.length > 0 && <div className="catalog-bulk">
        <strong>{validSelected.length} selected</strong>
        <button type="button" className="catalog-button" disabled={pending} onClick={async () => {
          const res = await mutate('order-bulk-process', { orderIds: validSelected }, 'Started processing selected orders.');
          if (res.ok) setSelected([]);
        }}>Start processing</button>
        <button type="button" className="catalog-button" disabled={pending} onClick={async () => {
          const res = await mutate('order-bulk-archive', { orderIds: validSelected }, 'Archived selected completed/cancelled orders.');
          if (res.ok) setSelected([]);
        }}>Archive eligible</button>
        <button type="button" className="catalog-button" onClick={() => downloadText('jerseytz-orders-selected.csv', exportOrdersCsv(orders.orders.filter(o => validSelected.includes(o.id))))}>Export selected</button>
        <button type="button" className="catalog-link" onClick={() => setSelected([])}>Clear</button>
      </div>}

      {shown.length ? <div className="admin-table-scroll catalog-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th><input type="checkbox" aria-label="Select visible orders" checked={shown.every(o => validSelected.includes(o.id))}
              onChange={e => setSelected(e.target.checked ? shown.map(o => o.id) : [])} /></th>
            <th>{sortBtn('Order', 'reference')}</th>
            <th>{sortBtn('Date', 'date')}</th>
            <th>{sortBtn('Customer', 'customer')}</th>
            {cols.source && <th>Source</th>}
            {cols.items && <th className="inv-num">Items</th>}
            <th className="inv-num">{sortBtn('Total', 'total')}</th>
            {cols.payment && <th>Payment</th>}
            {cols.fulfillment && <th>Fulfillment</th>}
            {cols.personalization && <th>Personalization</th>}
            <th><span className="admin-sr-only">Actions</span></th>
          </tr></thead>
          <tbody>
            {shown.map(order => {
              const qty = order.items.reduce((s, i) => s + i.quantity, 0);
              return <tr key={order.id} data-selected={validSelected.includes(order.id) || undefined}>
                <td><input type="checkbox" aria-label={`Select ${order.reference}`} checked={validSelected.includes(order.id)}
                  onChange={e => setSelected(p => e.target.checked ? [...p, order.id] : p.filter(id => id !== order.id))} /></td>
                <th scope="row"><Link className="catalog-link" href={`/admin/orders/${order.id}`}>#{order.reference}</Link></th>
                <td><time dateTime={order.createdAt}>{formatDate.format(new Date(order.createdAt))}</time></td>
                <td><strong>{customerFullName(order.customer)}</strong><br /><small className="catalog-muted">{order.customer.phone}</small></td>
                {cols.source && <td>{sourceText(order.source)}</td>}
                {cols.items && <td className="inv-num">{qty}</td>}
                <td className="inv-num"><strong>{formatPrice(order.total)}</strong></td>
                {cols.payment && <td><PaymentStatusBadge status={order.paymentStatus} /></td>}
                {cols.fulfillment && <td><FulfillmentStatusBadge status={order.fulfillmentStatus} /></td>}
                {cols.personalization && <td><PersonalizationStatusBadge status={order.personalizationStatus} /></td>}
                <td>
                  <details className="catalog-row-menu" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
                    <summary aria-label={`Actions for ${order.reference}`}><Ellipsis size={18} /></summary>
                    <div className="catalog-menu-items">
                      <Link href={`/admin/orders/${order.id}`}>View order</Link>
                      {order.status === 'open' && order.fulfillmentStatus === 'unfulfilled' && <button type="button" onClick={() => void mutate('order-start-processing', { orderId: order.id }, `Started processing ${order.reference}.`)}>Start processing</button>}
                      <Link href={`/admin/fulfillment/${order.id}`}>View fulfillment</Link>
                      <Link href={`/admin/orders/${order.id}/packing-slip`}>Print packing slip</Link>
                      {order.status === 'open' && order.fulfillmentStatus !== 'delivered' && <button type="button" className="catalog-text-danger" onClick={() => setCancelTarget(order)}>Cancel order</button>}
                    </div>
                  </details>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>{orders.orders.length ? 'No matching orders' : 'No orders created yet'}</strong>
        <p>{orders.orders.length ? 'Adjust your search or filters.' : 'Create a manual order from WhatsApp, Instagram, or walk-in sales to begin processing.'}</p>
        {orders.orders.length ? <button type="button" className="catalog-button" onClick={clearAll}>Clear filters</button>
          : <Link className="catalog-button catalog-primary" href="/admin/orders/new">Create order</Link>}
      </div>}

      <footer className="catalog-pagination">
        <span>{sorted.length ? `${(current - 1) * pageSize + 1}–${Math.min(current * pageSize, sorted.length)} of ${sorted.length}` : '0 orders'}</span>
        <label>Rows per page <select value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>
          {[10, 15, 25, 50].map(n => <option key={n}>{n}</option>)}
        </select></label>
        <div className="catalog-actions">
          <button type="button" className="catalog-button" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
          <button type="button" className="catalog-button" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
        </div>
      </footer>
    </section>

    {cancelTarget && <ConfirmDialog
      title={`Cancel order #${cancelTarget.reference}?`}
      action="Cancel order"
      danger
      cancel={() => setCancelTarget(undefined)}
      confirm={async () => {
        const res = await mutate('order-cancel', { orderId: cancelTarget.id, reason: cancelReason }, `Order #${cancelTarget.reference} cancelled.`);
        if (res.ok) setCancelTarget(undefined);
      }}
      pending={pending}
    >
      <p>Unfulfilled inventory reservations will be released and eligible pending personalization jobs cancelled. Paid orders will be flagged for refund review.</p>
      <Field label="Cancellation reason"><select value={cancelReason} onChange={e => setCancelReason(e.target.value as CancellationReason)}>
        <option value="customer-request">Customer request</option>
        <option value="payment-incomplete">Payment not completed</option>
        <option value="product-unavailable">Product unavailable</option>
        <option value="duplicate-order">Duplicate order</option>
        <option value="fulfillment-issue">Fulfillment issue</option>
        <option value="other">Other</option>
      </select></Field>
    </ConfirmDialog>}
  </div>;
}

export function DraftOrdersListing({ initialOrders, initialInventory, initialCatalogue }: {
  initialOrders: OrdersState;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
}) {
  const router = useRouter();
  const { orders, catalogue, pending, feedback, mutate } = useOrdersMutation(initialOrders, initialInventory, initialCatalogue);
  const [query, setQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<DraftOrder>();

  const filtered = orders.drafts.filter(d => {
    if (!query.trim()) return true;
    const hay = `${d.reference} ${customerFullName(d.customer)} ${d.customer.phone} ${d.source}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  });

  function estimateDraftTotal(draft: DraftOrder) {
    let total = 0;
    for (const item of draft.items) {
      const product = catalogue.products.find(p => p.id === item.productId);
      const variant = product?.variants.find(v => v.id === item.variantId);
      const unit = Math.max(0, (variant?.price ?? product?.price ?? 0) + item.priceAdjustment);
      const fee = item.personalization && (item.personalization.name || item.personalization.number) ? (product?.personalization.fee ?? 0) : 0;
      total += (unit + fee) * item.quantity;
    }
    return Math.max(0, total - draft.discountTotal) + draft.address.deliveryFee;
  }

  return <div className="catalog-listing">
    <PageHeading
      title="Draft orders"
      description="Prepare quotes and manual orders without deducting inventory until converted."
      actions={<Link className="catalog-button catalog-primary" href="/admin/orders/new"><Plus size={16} />Create draft order</Link>}
    />
    <OrdersSubnav draftsCount={orders.drafts.length} />
    {feedback}

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={query} placeholder="Search draft reference, customer or source" onChange={e => setQuery(e.target.value)} />
        </label>
      </div>
      {filtered.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Draft</th><th>Customer</th><th className="inv-num">Items</th><th className="inv-num">Estimated total</th>
            <th>Source</th><th>Created</th><th>Updated</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {filtered.map(draft => <tr key={draft.id}>
              <th scope="row"><Link className="catalog-link" href={`/admin/orders/${draft.id}/edit`}>#{draft.reference}</Link></th>
              <td><strong>{customerFullName(draft.customer)}</strong><br /><small className="catalog-muted">{draft.customer.phone || 'No phone yet'}</small></td>
              <td className="inv-num">{draft.items.reduce((s, i) => s + i.quantity, 0)}</td>
              <td className="inv-num"><strong>{formatPrice(estimateDraftTotal(draft))}</strong></td>
              <td>{sourceText(draft.source)}</td>
              <td>{formatDate.format(new Date(draft.createdAt))}</td>
              <td>{formatDate.format(new Date(draft.updatedAt))}</td>
              <td>
                <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
                  <Link className="catalog-button" href={`/admin/orders/${draft.id}/edit`}>Edit</Link>
                  <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={async () => {
                    const res = await mutate('order-create', {
                      idempotencyKey: crypto.randomUUID(),
                      draftId: draft.id,
                      source: draft.source,
                      customer: draft.customer,
                      address: draft.address,
                      items: draft.items,
                      discountTotal: draft.discountTotal,
                      notes: draft.notes,
                    }, `Converted draft #${draft.reference} to an order.`);
                    if (res.ok && res.meta?.orderId) router.push(`/admin/orders/${res.meta.orderId}`);
                  }}>Convert</button>
                  <button type="button" className="catalog-button" disabled={pending} onClick={() => void mutate('draft-duplicate', { draftId: draft.id }, 'Draft duplicated.')}>Duplicate</button>
                  <button type="button" className="catalog-button catalog-text-danger" onClick={() => setDeleteTarget(draft)}>Delete</button>
                </div>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No draft orders</strong>
        <p>Save an order as a draft from the Create order screen to review or convert it later.</p>
        <Link className="catalog-button catalog-primary" href="/admin/orders/new">Create draft order</Link>
      </div>}
    </section>

    {deleteTarget && <ConfirmDialog
      title={`Delete draft #${deleteTarget.reference}?`}
      action="Delete draft"
      danger
      cancel={() => setDeleteTarget(undefined)}
      confirm={async () => {
        const res = await mutate('draft-delete', { draftId: deleteTarget.id }, 'Draft deleted.');
        if (res.ok) setDeleteTarget(undefined);
      }}
      pending={pending}
    >
      <p>This draft will be permanently removed. No inventory is affected.</p>
    </ConfirmDialog>}
  </div>;
}
