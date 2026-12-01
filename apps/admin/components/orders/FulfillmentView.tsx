'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Printer, Truck } from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import type { InventoryState } from '../../lib/inventory/model';
import {
  customerFullName,
  fulfillmentStatuses,
  orderSources,
  summarizeFulfillment,
  type OrdersState,
  type PackingChecklist,
} from '../../lib/orders/model';
import { Check, ConfirmDialog, Field, PageHeading, Section, Thumbnail } from '../catalogue/Controls';
import {
  FulfillmentStatusBadge,
  OrdersSubnav,
  PersonalizationStatusBadge,
  useOrdersMutation,
} from './OrdersShell';

function orderAge(iso: string) {
  const hours = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 3_600_000));
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

export function FulfillmentQueue({ initialOrders, initialInventory, initialCatalogue }: {
  initialOrders: OrdersState;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
}) {
  const { orders, inventory, pending, feedback, mutate } = useOrdersMutation(initialOrders, initialInventory, initialCatalogue);
  const [status, setStatus] = useState('');
  const [locationId, setLocationId] = useState('');
  const [source, setSource] = useState('');
  const [needsPrint, setNeedsPrint] = useState('');

  const summary = summarizeFulfillment(orders);
  const locMap = new Map(inventory.locations.map(l => [l.id, l.name]));

  const queue = orders.orders.filter(o => {
    if (o.status === 'cancelled' || o.status === 'archived') return false;
    if (status && o.fulfillmentStatus !== status) return false;
    if (locationId && !o.items.some(i => i.locationId === locationId)) return false;
    if (source && o.source !== source) return false;
    if (needsPrint === 'yes' && o.personalizationStatus === 'not-required') return false;
    if (needsPrint === 'no' && o.personalizationStatus !== 'not-required') return false;
    return true;
  });

  return <div className="inv-stack">
    <PageHeading
      title="Fulfillment"
      description="Daily operational queue for picking, personalization readiness, packing, and dispatch."
    />
    <OrdersSubnav draftsCount={orders.drafts.length} />
    {feedback}

    <dl className="inv-summary" aria-label="Fulfillment summary">
      <div className="inv-stat"><dt>Awaiting processing</dt><dd>{summary.awaitingProcessing}</dd></div>
      <div className="inv-stat"><dt>Picking in progress</dt><dd>{summary.pickingInProgress}</dd></div>
      <div className="inv-stat"><dt>Awaiting personalization</dt><dd>{summary.awaitingPersonalization}</dd></div>
      <div className="inv-stat"><dt>Ready to pack</dt><dd>{summary.readyToPack}</dd></div>
      <div className="inv-stat"><dt>Ready to dispatch</dt><dd>{summary.readyToDispatch}</dd></div>
      <div className="inv-stat"><dt>Dispatched</dt><dd>{summary.dispatched}</dd></div>
    </dl>

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-filters" style={{ paddingTop: 12 }}>
        <Field label="Fulfillment status"><select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All active</option>{fulfillmentStatuses.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Location"><select value={locationId} onChange={e => setLocationId(e.target.value)}>
          <option value="">All locations</option>{inventory.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select></Field>
        <Field label="Personalization"><select value={needsPrint} onChange={e => setNeedsPrint(e.target.value)}>
          <option value="">All</option><option value="yes">Requires printing</option><option value="no">No printing</option>
        </select></Field>
        <Field label="Source"><select value={source} onChange={e => setSource(e.target.value)}>
          <option value="">All</option>{orderSources.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
      </div>

      {queue.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Order</th><th>Customer</th><th className="inv-num">Items</th><th className="inv-num">Qty</th>
            <th>Location</th><th>Personalization</th><th>Status</th><th>Age</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {queue.map(order => <tr key={order.id}>
              <th scope="row"><Link className="catalog-link" href={`/admin/fulfillment/${order.id}`}>#{order.reference}</Link></th>
              <td>{customerFullName(order.customer)}<br /><small className="catalog-muted">{order.address.region || '—'}</small></td>
              <td className="inv-num">{order.items.length}</td>
              <td className="inv-num">{order.items.reduce((s, i) => s + i.quantity, 0)}</td>
              <td>{locMap.get(order.items[0]?.locationId ?? '') ?? 'Default'}</td>
              <td><PersonalizationStatusBadge status={order.personalizationStatus} /></td>
              <td><FulfillmentStatusBadge status={order.fulfillmentStatus} /></td>
              <td>{orderAge(order.createdAt)}</td>
              <td>
                <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
                  {order.fulfillmentStatus === 'unfulfilled' && <button type="button" className="catalog-button catalog-primary" disabled={pending}
                    onClick={() => void mutate('order-start-processing', { orderId: order.id }, `Started processing #${order.reference}.`)}>Start</button>}
                  <Link className="catalog-button" href={`/admin/fulfillment/${order.id}`}>Fulfill</Link>
                  <Link className="catalog-button" href={`/admin/orders/${order.id}/packing-slip`}>Slip</Link>
                </div>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>Fulfillment queue is clear</strong>
        <p>Orders ready for picking, packing, or dispatch will appear here.</p>
      </div>}
    </section>
  </div>;
}

export function FulfillmentDetailView({ orderId, initialOrders, initialInventory, initialCatalogue, assets }: {
  orderId: string;
  initialOrders: OrdersState;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
  assets: string[];
}) {
  const { orders, inventory, pending, feedback, mutate } = useOrdersMutation(initialOrders, initialInventory, initialCatalogue);
  const order = orders.orders.find(o => o.id === orderId)!;
  const orderJobs = orders.jobs.filter(j => j.orderId === order.id && j.status !== 'cancelled');
  const locMap = new Map(inventory.locations.map(l => [l.id, l.name]));

  const [picked, setPicked] = useState<Record<string, number>>(
    Object.fromEntries(order.items.map(i => [i.id, i.pickedQuantity])),
  );
  const [dispatchQty, setDispatchQty] = useState<Record<string, number>>(
    Object.fromEntries(order.items.map(i => [i.id, Math.max(0, i.quantity - i.fulfilledQuantity)])),
  );
  const [checklist, setChecklist] = useState<PackingChecklist>(order.packingChecklist);
  const [method, setMethod] = useState(order.address.method || 'Standard delivery');
  const [provider, setProvider] = useState('');
  const [trackingRef, setTrackingRef] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmDispatch, setConfirmDispatch] = useState(false);

  const hasRemaining = order.items.some(i => i.fulfilledQuantity < i.quantity);
  const blockedByPrint = orderJobs.some(j => j.status !== 'completed');

  return <div className="inv-stack">
    <PageHeading
      title={`Fulfillment · #${order.reference}`}
      description={`${customerFullName(order.customer)} · ${[order.address.district, order.address.region].filter(Boolean).join(', ') || 'No region set'}`}
      back={{ href: '/admin/fulfillment', label: 'Fulfillment queue' }}
      actions={<>
        <FulfillmentStatusBadge status={order.fulfillmentStatus} />
        <Link className="catalog-button" href={`/admin/orders/${order.id}`}>Order detail</Link>
        <Link className="catalog-button" href={`/admin/orders/${order.id}/packing-slip`}><Printer size={15} />Packing slip</Link>
        {order.fulfillmentStatus === 'dispatched' && <button type="button" className="catalog-button catalog-primary" disabled={pending}
          onClick={() => void mutate('fulfillment-deliver', { orderId: order.id }, `Order #${order.reference} marked delivered.`)}>Mark delivered</button>}
      </>}
    />
    <OrdersSubnav draftsCount={orders.drafts.length} />
    {feedback}

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title="Picking & fulfillment quantities" description="Record picked units and choose full or partial dispatch quantities.">
          <div className="admin-table-scroll">
            <table className="admin-table catalog-table" style={{ minWidth: 640 }}>
              <thead><tr>
                <th>Jersey</th><th>SKU</th><th>Location</th><th className="inv-num">Ordered</th>
                <th className="inv-num">Reserved</th><th className="inv-num">Fulfilled</th>
                <th>Picked</th><th>Dispatch now</th>
              </tr></thead>
              <tbody>
                {order.items.map(item => {
                  const remaining = item.quantity - item.fulfilledQuantity;
                  return <tr key={item.id}>
                    <th scope="row"><div className="catalog-row-name">
                      <Thumbnail media={item.snapshot.image ? { key: item.snapshot.image, alt: item.snapshot.productName } : undefined} assets={assets} />
                      <span><strong>{item.snapshot.productName} · {item.snapshot.size}</strong>
                        {item.snapshot.personalization && <small>Print: {item.snapshot.personalization.name} #{item.snapshot.personalization.number}</small>}
                      </span>
                    </div></th>
                    <td><code>{item.snapshot.sku}</code></td>
                    <td>{locMap.get(item.locationId) ?? 'Default'}</td>
                    <td className="inv-num">{item.quantity}</td>
                    <td className="inv-num">{item.reservedQuantity}</td>
                    <td className="inv-num">{item.fulfilledQuantity}</td>
                    <td><input type="number" className="inv-count-input" min={0} max={remaining} disabled={!remaining}
                      value={picked[item.id] ?? 0}
                      onChange={e => setPicked(p => ({ ...p, [item.id]: Number.isSafeInteger(e.target.valueAsNumber) ? e.target.valueAsNumber : 0 }))} /></td>
                    <td><input type="number" className="inv-count-input" min={0} max={remaining} disabled={!remaining}
                      value={dispatchQty[item.id] ?? 0}
                      onChange={e => setDispatchQty(p => ({ ...p, [item.id]: Number.isSafeInteger(e.target.valueAsNumber) ? e.target.valueAsNumber : 0 }))} /></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
          <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="catalog-button" disabled={pending || !hasRemaining} onClick={() => void mutate('fulfillment-progress', {
              orderId: order.id,
              picked: Object.entries(picked).map(([orderItemId, pickedQuantity]) => ({ orderItemId, pickedQuantity })),
              packingChecklist: checklist,
            }, 'Saved picking and packing progress.')}>Save picking progress</button>
            <button type="button" className="catalog-button" disabled={pending || !hasRemaining || blockedByPrint} onClick={() => void mutate('fulfillment-progress', {
              orderId: order.id,
              picked: Object.entries(picked).map(([orderItemId, pickedQuantity]) => ({ orderItemId, pickedQuantity })),
              packingChecklist: checklist,
              markReady: true,
            }, 'Order marked ready to dispatch.')}>Mark ready to dispatch</button>
          </div>
        </Section>

        {orderJobs.length > 0 && <Section title="Personalization readiness" description="Personalized jerseys cannot be dispatched before passing quality control.">
          {orderJobs.map(job => <div key={job.id} className="catalog-picker-row">
            <span><Link className="catalog-link" href={`/admin/personalization/${job.id}`}><strong>{job.reference}</strong> · {job.productName} ({job.size}) — {job.customName} #{job.customNumber}</Link></span>
            <PersonalizationStatusBadge status={job.status} />
          </div>)}
        </Section>}

        <Section title="Packing checklist">
          <div className="ord-checklist">
            <Check label="Correct jersey & edition" checked={checklist.correctJersey} onChange={v => setChecklist(c => ({ ...c, correctJersey: v }))} />
            <Check label="Correct size" checked={checklist.correctSize} onChange={v => setChecklist(c => ({ ...c, correctSize: v }))} />
            <Check label="Correct quantity" checked={checklist.correctQuantity} onChange={v => setChecklist(c => ({ ...c, correctQuantity: v }))} />
            <Check label="Personalization verified (if applicable)" checked={checklist.personalizationVerified} onChange={v => setChecklist(c => ({ ...c, personalizationVerified: v }))} />
            <Check label="Product condition checked" checked={checklist.conditionChecked} onChange={v => setChecklist(c => ({ ...c, conditionChecked: v }))} />
            <Check label="Packaging completed" checked={checklist.packagingCompleted} onChange={v => setChecklist(c => ({ ...c, packagingCompleted: v }))} />
          </div>
        </Section>
      </div>

      <aside className="catalog-form-side">
        <Section title="Dispatch preparation" description="Confirming dispatch deducts physical stock and releases reservations once.">
          <Field label="Delivery method"><input value={method} onChange={e => setMethod(e.target.value)} /></Field>
          <Field label="Delivery provider (optional)"><input value={provider} placeholder="e.g. Local rider / courier" onChange={e => setProvider(e.target.value)} /></Field>
          <Field label="Tracking reference (optional)"><input value={trackingRef} onChange={e => setTrackingRef(e.target.value)} /></Field>
          <Field label="Dispatch notes"><textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
          <button type="button" className="catalog-button catalog-primary" disabled={pending || !hasRemaining || order.status !== 'open'} onClick={() => setConfirmDispatch(true)}>
            <Truck size={15} />Confirm dispatch
          </button>
        </Section>

        {order.fulfillments.length > 0 && <Section title="Recorded shipments">
          {order.fulfillments.map(f => <div key={f.id} className="ord-note">
            <strong>{f.reference}</strong> · {f.deliveryMethod}
            {f.trackingReference && <div>Tracking: <code>{f.trackingReference}</code></div>}
            <small>{f.items.map(i => `${i.quantity}× ${i.sku}`).join(', ')}</small>
          </div>)}
        </Section>}
      </aside>
    </div>

    {confirmDispatch && <ConfirmDialog
      title={`Dispatch shipment for #${order.reference}?`}
      action="Dispatch & deduct stock"
      cancel={() => setConfirmDispatch(false)}
      confirm={async () => {
        const items = Object.entries(dispatchQty).filter(([, q]) => q > 0).map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
        const res = await mutate('fulfillment-dispatch', {
          idempotencyKey: crypto.randomUUID(),
          orderId: order.id,
          deliveryMethod: method,
          provider,
          trackingReference: trackingRef,
          notes,
          items,
        }, 'Shipment dispatched and inventory updated.');
        if (res.ok) setConfirmDispatch(false);
      }}
      pending={pending}
    >
      <p>This will deduct physical on-hand stock, release reservations, and record immutable <code>order-fulfilled</code> inventory movements.</p>
    </ConfirmDialog>}
  </div>;
}
