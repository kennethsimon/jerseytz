'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Printer, RotateCcw } from 'lucide-react';
import { formatPrice } from '../../lib/commerce';
import type { Catalogue } from '../../lib/catalogue/model';
import type { InventoryState } from '../../lib/inventory/model';
import {
  cancellationReasons,
  customerFullName,
  lineEffectiveUnitPrice,
  returnReasons,
  type AdminOrder,
  type CancellationReason,
  type OrderAddress,
  type OrdersState,
  type ReturnReason,
} from '../../lib/orders/model';
import { Amount, ConfirmDialog, Field, PageHeading, Section, Thumbnail } from '../catalogue/Controls';
import { Drawer } from '../inventory/InventoryShell';
import {
  FulfillmentStatusBadge,
  OrderStatusBadge,
  OrdersSubnav,
  PaymentStatusBadge,
  PersonalizationStatusBadge,
  sourceText,
  useOrdersMutation,
} from './OrdersShell';

const formatDateTime = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' });

export function OrderDetailView({ orderId, initialOrders, initialInventory, initialCatalogue, assets, storefront }: {
  orderId: string;
  initialOrders: OrdersState;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
  assets: string[];
  storefront: string;
}) {
  const router = useRouter();
  const { orders, inventory: _inventory, pending, feedback, mutate } = useOrdersMutation(initialOrders, initialInventory, initialCatalogue);
  const order = orders.orders.find(o => o.id === orderId)!;
  const orderJobs = orders.jobs.filter(j => j.orderId === order.id);

  const [payOpen, setPayOpen] = useState(false);
  const [payMethod, setPayMethod] = useState('M-Pesa (manual dev record)');
  const [payAmount, setPayAmount] = useState<number | null>(Math.max(0, order.total - order.amountPaid));
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState<CancellationReason>('customer-request');
  const [cancelNotes, setCancelNotes] = useState('');

  const [returnOpen, setReturnOpen] = useState(false);
  const [returnReason, setReturnReason] = useState<ReturnReason>('wrong-size');
  const [returnExpl, setReturnExpl] = useState('');
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});

  const [noteText, setNoteText] = useState('');
  const [editDelivery, setEditDelivery] = useState(false);
  const [deliveryDraft, setDeliveryDraft] = useState<OrderAddress>(order.address);

  const outstanding = Math.max(0, order.total - order.amountPaid);
  const canEditDelivery = order.status === 'open' && !['dispatched', 'delivered', 'returned'].includes(order.fulfillmentStatus);
  const canReturn = order.items.some(i => i.fulfilledQuantity > i.returnedQuantity);
  const trackingHref = `${storefront}/track-order/${encodeURIComponent(order.reference)}?token=${encodeURIComponent(order.trackingToken)}`;
  const confirmationHref = `${storefront}/order-confirmation/${encodeURIComponent(order.reference)}?token=${encodeURIComponent(order.trackingToken)}`;

  return <div className="inv-stack">
    <PageHeading
      title={`Order #${order.reference}`}
      description={`${formatDateTime.format(new Date(order.createdAt))} · ${sourceText(order.source)}`}
      back={{ href: '/admin/orders', label: 'Orders' }}
      actions={<>
        {order.status === 'open' && order.paymentStatus !== 'paid' && <button type="button" className="catalog-button" disabled={pending} onClick={() => { setPayAmount(outstanding); setPayOpen(true); }}>Record manual payment</button>}
        {order.status === 'open' && order.fulfillmentStatus === 'unfulfilled' && <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('order-start-processing', { orderId: order.id }, 'Order processing started and inventory reserved.')}>Start processing</button>}
        {order.status === 'open' && order.fulfillmentStatus !== 'unfulfilled' && order.fulfillmentStatus !== 'delivered' && <Link className="catalog-button catalog-primary" href={`/admin/fulfillment/${order.id}`}>Open fulfillment</Link>}
        <Link className="catalog-button" href={`/admin/orders/${order.id}/packing-slip`}><Printer size={15} />Packing slip</Link>
        {canReturn && <button type="button" className="catalog-button" onClick={() => setReturnOpen(true)}><RotateCcw size={15} />Create return</button>}
        {order.status === 'open' && order.fulfillmentStatus !== 'delivered' && <button type="button" className="catalog-button catalog-text-danger" onClick={() => setCancelOpen(true)}>Cancel</button>}
        {(order.status === 'completed' || order.status === 'cancelled') && <button type="button" className="catalog-button" disabled={pending} onClick={() => void mutate('order-archive', { orderId: order.id }, 'Order archived.')}>Archive</button>}
      </>}
    />
    <OrdersSubnav draftsCount={orders.drafts.length} />
    {feedback}

    <div className="ord-badge-row">
      <OrderStatusBadge status={order.status} />
      <PaymentStatusBadge status={order.paymentStatus} />
      <FulfillmentStatusBadge status={order.fulfillmentStatus} />
      <PersonalizationStatusBadge status={order.personalizationStatus} />
      {order.refundReviewRequired && <span className="admin-status" data-tone="danger"><i aria-hidden="true" />Refund review required</span>}
      <a className="catalog-link" href={confirmationHref} target="_blank" rel="noreferrer" style={{ marginLeft: 'auto', fontSize: 12 }}>Customer confirmation <ArrowUpRight size={13} style={{ display: 'inline' }} /></a>
      <a className="catalog-link" href={trackingHref} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>Customer tracking <ArrowUpRight size={13} style={{ display: 'inline' }} /></a>
    </div>

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title="Order items" description="Historical product snapshots recorded when this order was placed.">
          <div className="admin-table-scroll">
            <table className="admin-table catalog-table" style={{ minWidth: 620 }}>
              <thead><tr>
                <th>Jersey</th><th>Size / SKU</th><th className="inv-num">Qty</th><th className="inv-num">Reserved</th>
                <th className="inv-num">Fulfilled</th><th className="inv-num">Unit price</th><th className="inv-num">Line total</th>
              </tr></thead>
              <tbody>
                {order.items.map(item => {
                  const unit = lineEffectiveUnitPrice(item.snapshot);
                  const lineTotal = (unit + (item.snapshot.personalization?.fee ?? 0)) * item.quantity;
                  return <tr key={item.id}>
                    <th scope="row">
                      <div className="catalog-row-name">
                        <Thumbnail media={item.snapshot.image ? { key: item.snapshot.image, alt: item.snapshot.productName } : undefined} assets={assets} />
                        <span>
                          <strong>{item.snapshot.productName}</strong>
                          <small>{[item.snapshot.season, item.snapshot.edition].filter(Boolean).join(' · ')}</small>
                          {item.snapshot.personalization && <small>Print: <strong>{item.snapshot.personalization.name || '—'} #{item.snapshot.personalization.number || '—'}</strong> (+{formatPrice(item.snapshot.personalization.fee)})</small>}
                        </span>
                      </div>
                    </th>
                    <td>{item.snapshot.size}<br /><code>{item.snapshot.sku}</code></td>
                    <td className="inv-num">{item.quantity}</td>
                    <td className="inv-num">{item.reservedQuantity}</td>
                    <td className="inv-num">{item.fulfilledQuantity}</td>
                    <td className="inv-num">{formatPrice(unit)}</td>
                    <td className="inv-num"><strong>{formatPrice(lineTotal)}</strong></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
          {orderJobs.length > 0 && <div style={{ display: 'grid', gap: 6 }}>
            <strong style={{ fontSize: 12 }}>Personalization jobs</strong>
            {orderJobs.map(job => <div key={job.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <Link className="catalog-link" href={`/admin/personalization/${job.id}`}><code>{job.reference}</code> · {job.productName} ({job.size}) — {job.customName} #{job.customNumber}</Link>
              <PersonalizationStatusBadge status={job.status} />
            </div>)}
          </div>}
        </Section>

        <Section title="Financial summary" description={order.paymentStatus === 'paid' ? 'Recorded development payment received.' : 'Estimated total pending payment confirmation.'}>
          <div className="ord-fin">
            <div><span>Merchandise subtotal</span><span>{formatPrice(order.merchandiseSubtotal)}</span></div>
            <div><span>Personalization fees</span><span>{formatPrice(order.personalizationTotal)}</span></div>
            {order.discountTotal > 0 && <div><span>Discounts</span><span>−{formatPrice(order.discountTotal)}</span></div>}
            <div><span>Delivery charge</span><span>{formatPrice(order.deliveryFee)}</span></div>
            <div className="ord-fin-total"><span>Order total</span><span>{formatPrice(order.total)}</span></div>
            <div><span>Amount paid</span><span>{formatPrice(order.amountPaid)}</span></div>
            <div><span>Outstanding</span><strong>{formatPrice(outstanding)}</strong></div>
            {order.amountRefunded > 0 && <div><span>Refunded</span><span>{formatPrice(order.amountRefunded)}</span></div>}
          </div>
          {order.payments.length > 0 && <div style={{ display: 'grid', gap: 6 }}>
            <strong style={{ fontSize: 12 }}>Recorded payment events</strong>
            {order.payments.map(p => <div key={p.id} className="ord-note">
              <strong>{p.method}</strong> · {formatPrice(p.amount)} {p.reference && <>· Ref <code>{p.reference}</code></>}
              <small>{p.kind === 'manual-dev' ? 'Manual development record (not provider-verified)' : 'Provider verified'} · {formatDateTime.format(new Date(p.recordedAt))}</small>
            </div>)}
          </div>}
        </Section>

        <Section title="Order timeline" description="Chronological audit trail of actual order events.">
          <ul className="ord-timeline">
            {order.timeline.map(event => <li key={event.id}>
              <span className="ord-dot" aria-hidden="true" />
              <div>
                <strong>{event.title}</strong>
                {event.detail && <p>{event.detail}</p>}
                <small>{formatDateTime.format(new Date(event.at))} · {event.actor}{event.customerVisible ? ' · Visible on tracking' : ' · Internal'}</small>
              </div>
            </li>)}
          </ul>
        </Section>
      </div>

      <aside className="catalog-form-side">
        <Section title="Customer">
          <dl className="inv-dl" style={{ gridTemplateColumns: '1fr' }}>
            <div><dt>Name</dt><dd>{customerFullName(order.customer)} {order.customer.isGuest ? '(Guest)' : ''}</dd></div>
            <div><dt>Phone</dt><dd>{order.customer.phone}</dd></div>
            {order.customer.email && <div><dt>Email</dt><dd>{order.customer.email}</dd></div>}
          </dl>
        </Section>

        <Section title="Delivery information">
          <dl className="inv-dl" style={{ gridTemplateColumns: '1fr' }}>
            <div><dt>Method</dt><dd>{order.address.method || '—'}</dd></div>
            <div><dt>Destination</dt><dd>{[order.address.street, order.address.ward, order.address.district, order.address.region].filter(Boolean).join(', ') || '—'}</dd></div>
            {order.address.building && <div><dt>Building</dt><dd>{order.address.building}</dd></div>}
            {order.address.landmark && <div><dt>Landmark</dt><dd>{order.address.landmark}</dd></div>}
            {order.address.instructions && <div><dt>Instructions</dt><dd>{order.address.instructions}</dd></div>}
            {order.fulfillments[0]?.trackingReference && <div><dt>Tracking reference</dt><dd><code>{order.fulfillments[0].trackingReference}</code></dd></div>}
          </dl>
          {canEditDelivery && <button type="button" className="catalog-button" onClick={() => { setDeliveryDraft(order.address); setEditDelivery(true); }}>Edit delivery details</button>}
        </Section>

        <Section title="Internal notes" description="Never shown on customer tracking or confirmation pages.">
          <div style={{ display: 'grid', gap: 8 }}>
            <textarea rows={2} value={noteText} placeholder="Add internal note…" onChange={e => setNoteText(e.target.value)} style={{ padding: 7, border: '1px solid #d4d4d8', borderRadius: 5, font: 'inherit' }} />
            <button type="button" className="catalog-button" disabled={pending || !noteText.trim()} onClick={async () => {
              const res = await mutate('order-note', { orderId: order.id, text: noteText }, 'Internal note added.');
              if (res.ok) setNoteText('');
            }}>Add note</button>
            {order.notes.map(n => <div key={n.id} className="ord-note">{n.text}<small>{n.author} · {formatDateTime.format(new Date(n.at))}</small></div>)}
          </div>
        </Section>
      </aside>
    </div>

    {payOpen && <ConfirmDialog
      title="Record manual development payment"
      action="Record payment"
      cancel={() => setPayOpen(false)}
      confirm={async () => {
        const res = await mutate('payment-record', {
          idempotencyKey: crypto.randomUUID(),
          orderId: order.id,
          method: payMethod,
          amount: payAmount ?? 0,
          reference: payRef,
          notes: payNotes,
        }, 'Manual development payment recorded.');
        if (res.ok) setPayOpen(false);
      }}
      pending={pending}
    >
      <p className="catalog-muted">This records a manual development payment and reserves available stock. It does not contact a live mobile money or card provider.</p>
      <Field label="Payment method"><input value={payMethod} onChange={e => setPayMethod(e.target.value)} /></Field>
      <Amount label="Amount received (TZS)" value={payAmount} onChange={setPayAmount} />
      <Field label="Reference"><input value={payRef} placeholder="e.g. MPESA-REF" onChange={e => setPayRef(e.target.value)} /></Field>
      <Field label="Notes"><input value={payNotes} onChange={e => setPayNotes(e.target.value)} /></Field>
    </ConfirmDialog>}

    {cancelOpen && <ConfirmDialog
      title={`Cancel order #${order.reference}?`}
      action="Confirm cancellation"
      danger
      cancel={() => setCancelOpen(false)}
      confirm={async () => {
        const res = await mutate('order-cancel', { orderId: order.id, reason: cancelReason, notes: cancelNotes }, `Order #${order.reference} cancelled.`);
        if (res.ok) setCancelOpen(false);
      }}
      pending={pending}
    >
      <p>Reserved units ({order.items.reduce((s, i) => s + i.reservedQuantity, 0)}) will be released. Pending personalization jobs will be cancelled. {order.amountPaid > 0 ? 'Paid amount will be flagged for refund review (not auto-refunded).' : ''}</p>
      <Field label="Cancellation reason"><select value={cancelReason} onChange={e => setCancelReason(e.target.value as CancellationReason)}>
        {cancellationReasons.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select></Field>
      <Field label="Internal notes"><textarea rows={2} value={cancelNotes} onChange={e => setCancelNotes(e.target.value)} /></Field>
    </ConfirmDialog>}

    {returnOpen && <ConfirmDialog
      title={`Create return for #${order.reference}`}
      action="Create return request"
      cancel={() => setReturnOpen(false)}
      confirm={async () => {
        const items = Object.entries(returnQtys).filter(([, q]) => q > 0).map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
        const res = await mutate('return-create', { orderId: order.id, reason: returnReason, explanation: returnExpl, items }, 'Return request created.');
        if (res.ok && res.meta?.returnId) { setReturnOpen(false); router.push(`/admin/orders/returns/${res.meta.returnId}`); }
      }}
      pending={pending}
    >
      <Field label="Return reason"><select value={returnReason} onChange={e => setReturnReason(e.target.value as ReturnReason)}>
        {returnReasons.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select></Field>
      <Field label="Customer explanation"><textarea rows={2} value={returnExpl} onChange={e => setReturnExpl(e.target.value)} /></Field>
      {order.items.filter(i => i.fulfilledQuantity > i.returnedQuantity).map(item => <div key={item.id} className="catalog-picker-row">
        <span><strong>{item.snapshot.productName} ({item.snapshot.size})</strong><small>Eligible: {item.fulfilledQuantity - item.returnedQuantity}</small></span>
        <input type="number" className="inv-count-input" min={0} max={item.fulfilledQuantity - item.returnedQuantity} value={returnQtys[item.id] ?? 0}
          onChange={e => setReturnQtys(p => ({ ...p, [item.id]: Number.isSafeInteger(e.target.valueAsNumber) ? e.target.valueAsNumber : 0 }))} />
      </div>)}
    </ConfirmDialog>}

    {editDelivery && <Drawer
      title="Edit delivery details"
      onClose={() => setEditDelivery(false)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => setEditDelivery(false)}>Cancel</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={async () => {
          const res = await mutate('order-delivery', { orderId: order.id, address: deliveryDraft }, 'Delivery details updated.');
          if (res.ok) setEditDelivery(false);
        }}>Save delivery</button>
      </>}
    >
      <Field label="Delivery method"><input value={deliveryDraft.method} onChange={e => setDeliveryDraft(a => ({ ...a, method: e.target.value }))} /></Field>
      <Amount label="Delivery fee (TZS)" value={deliveryDraft.deliveryFee} onChange={v => setDeliveryDraft(a => ({ ...a, deliveryFee: v ?? 0 }))} />
      <Field label="Region"><input value={deliveryDraft.region} onChange={e => setDeliveryDraft(a => ({ ...a, region: e.target.value }))} /></Field>
      <Field label="District"><input value={deliveryDraft.district} onChange={e => setDeliveryDraft(a => ({ ...a, district: e.target.value }))} /></Field>
      <Field label="Ward"><input value={deliveryDraft.ward} onChange={e => setDeliveryDraft(a => ({ ...a, ward: e.target.value }))} /></Field>
      <Field label="Street"><input value={deliveryDraft.street} onChange={e => setDeliveryDraft(a => ({ ...a, street: e.target.value }))} /></Field>
      <Field label="Building"><input value={deliveryDraft.building} onChange={e => setDeliveryDraft(a => ({ ...a, building: e.target.value }))} /></Field>
      <Field label="Landmark"><input value={deliveryDraft.landmark} onChange={e => setDeliveryDraft(a => ({ ...a, landmark: e.target.value }))} /></Field>
      <Field label="Instructions"><textarea rows={2} value={deliveryDraft.instructions} onChange={e => setDeliveryDraft(a => ({ ...a, instructions: e.target.value }))} /></Field>
    </Drawer>}
  </div>;
}

export function PrintableOrderDocument({ order }: { order: AdminOrder }) {
  const [docType, setDocType] = useState<'packing-slip' | 'order-summary'>('packing-slip');

  return <div className="inv-stack">
    <div className="no-print">
      <PageHeading
        title={docType === 'packing-slip' ? `Packing slip · #${order.reference}` : `Order summary · #${order.reference}`}
        back={{ href: `/admin/orders/${order.id}`, label: `Order #${order.reference}` }}
        actions={<>
          <button type="button" className={`catalog-button ${docType === 'packing-slip' ? 'catalog-primary' : ''}`} onClick={() => setDocType('packing-slip')}>Packing slip</button>
          <button type="button" className={`catalog-button ${docType === 'order-summary' ? 'catalog-primary' : ''}`} onClick={() => setDocType('order-summary')}>Customer order summary</button>
          <button type="button" className="catalog-button catalog-primary" onClick={() => window.print()}><Printer size={15} />Print / Save PDF</button>
        </>}
      />
    </div>

    <article className="ord-slip">
      <header className="ord-slip-head">
        <div>
          <div className="ord-slip-brand">JerseyTZ<span>.</span></div>
          <p style={{ fontSize: 12, color: '#52525b' }}>{docType === 'packing-slip' ? 'Packing Slip (Internal Fulfillment Copy)' : 'Customer Order Summary (Not a Fiscal Tax Invoice)'}</p>
        </div>
        <div style={{ textAlign: 'right', fontSize: 12 }}>
          <strong>Order #{order.reference}</strong>
          <div>{formatDateTime.format(new Date(order.createdAt))}</div>
          <div>Payment: {order.paymentStatus}</div>
        </div>
      </header>

      <div className="ord-slip-grid">
        <div>
          <strong>Ship to</strong>
          <div>{customerFullName(order.customer)}</div>
          <div>{[order.address.street, order.address.ward, order.address.district, order.address.region].filter(Boolean).join(', ') || 'Pickup / TBD'}</div>
          {order.address.building && <div>{order.address.building}</div>}
          {order.address.landmark && <div>Landmark: {order.address.landmark}</div>}
        </div>
        <div>
          <strong>Delivery details</strong>
          <div>Method: {order.address.method || 'Standard'}</div>
          {order.fulfillments[0]?.trackingReference && <div>Tracking: {order.fulfillments[0].trackingReference}</div>}
          {order.address.instructions && <div>Note: {order.address.instructions}</div>}
        </div>
      </div>

      <table className="ord-slip-table">
        <thead><tr>
          <th>Product</th><th>Size</th><th>SKU</th><th>Personalization</th><th className="inv-num">Qty</th>
          {docType === 'order-summary' && <th className="inv-num">Total</th>}
        </tr></thead>
        <tbody>
          {order.items.map(item => {
            const unit = lineEffectiveUnitPrice(item.snapshot);
            const total = (unit + (item.snapshot.personalization?.fee ?? 0)) * item.quantity;
            return <tr key={item.id}>
              <td><strong>{item.snapshot.productName}</strong><br /><span style={{ color: '#52525b' }}>{item.snapshot.season} · {item.snapshot.edition}</span></td>
              <td>{item.snapshot.size}</td>
              <td><code>{item.snapshot.sku}</code></td>
              <td>{item.snapshot.personalization ? `${item.snapshot.personalization.name || '—'} #${item.snapshot.personalization.number || '—'}` : 'None'}</td>
              <td className="inv-num"><strong>{item.quantity}</strong></td>
              {docType === 'order-summary' && <td className="inv-num">{formatPrice(total)}</td>}
            </tr>;
          })}
        </tbody>
      </table>

      {docType === 'packing-slip' ? <section>
        <strong style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>Packing checklist</strong>
        <div className="ord-slip-check">
          <span>[ ] Correct jersey &amp; edition</span>
          <span>[ ] Correct size</span>
          <span>[ ] Correct quantity</span>
          <span>[ ] Personalization spelling &amp; number verified</span>
          <span>[ ] Garment condition checked</span>
          <span>[ ] Packaging sealed</span>
        </div>
      </section> : <div className="ord-fin" style={{ maxWidth: 320, marginLeft: 'auto', width: '100%' }}>
        <div><span>Merchandise subtotal</span><span>{formatPrice(order.merchandiseSubtotal)}</span></div>
        <div><span>Personalization fees</span><span>{formatPrice(order.personalizationTotal)}</span></div>
        {order.discountTotal > 0 && <div><span>Discounts</span><span>−{formatPrice(order.discountTotal)}</span></div>}
        <div><span>Delivery charge</span><span>{formatPrice(order.deliveryFee)}</span></div>
        <div className="ord-fin-total"><span>Total (TZS)</span><span>{formatPrice(order.total)}</span></div>
        <div><span>Recorded payment status</span><span>{order.paymentStatus}</span></div>
      </div>}
    </article>
  </div>;
}
