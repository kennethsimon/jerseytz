'use client';

import { useState } from 'react';
import Link from 'next/link';
import { formatPrice } from '../../lib/commerce';
import type { Catalogue } from '../../lib/catalogue/model';
import type { InventoryState } from '../../lib/inventory/model';
import {
  returnReasons,
  returnStatuses,
  type OrdersState,
  type RestockDecision,
  type ReturnStatus,
} from '../../lib/orders/model';
import { Check, Field, PageHeading, Section } from '../catalogue/Controls';
import { OrdersSubnav, ReturnStatusBadge, useOrdersMutation } from './OrdersShell';

const reasonMap = new Map<string, string>(returnReasons);
const formatDate = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeZone: 'Africa/Dar_es_Salaam' });

export function ReturnsListing({ initialOrders, initialInventory, initialCatalogue }: {
  initialOrders: OrdersState;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
}) {
  const { orders } = useOrdersMutation(initialOrders, initialInventory, initialCatalogue);

  return <div className="inv-stack">
    <PageHeading
      title="Returns"
      description="Review return requests, inspect received jerseys, and record restocking decisions."
    />
    <OrdersSubnav draftsCount={orders.drafts.length} openReturnsCount={orders.returns.filter(r => !['completed', 'rejected', 'cancelled'].includes(r.status)).length} />

    <section className="admin-panel catalog-table-panel">
      {orders.returns.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Return</th><th>Order</th><th>Customer</th><th className="inv-num">Items</th>
            <th>Reason</th><th>Status</th><th>Requested</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {orders.returns.map(ret => <tr key={ret.id}>
              <th scope="row"><Link className="catalog-link" href={`/admin/orders/returns/${ret.id}`}><code>{ret.reference}</code></Link></th>
              <td><Link href={`/admin/orders/${ret.orderId}`}>#{ret.orderReference}</Link></td>
              <td>{ret.customerName}</td>
              <td className="inv-num">{ret.items.reduce((s, i) => s + i.quantity, 0)}</td>
              <td>{reasonMap.get(ret.reason) ?? ret.reason}</td>
              <td><ReturnStatusBadge status={ret.status} /></td>
              <td>{formatDate.format(new Date(ret.requestedAt))}</td>
              <td><Link className="catalog-button" href={`/admin/orders/returns/${ret.id}`}>Inspect</Link></td>
            </tr>)}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No return requests</strong>
        <p>Return requests can be created from any fulfilled order detail page.</p>
        <Link className="catalog-button" href="/admin/orders">View orders</Link>
      </div>}
    </section>
  </div>;
}

export function ReturnDetailView({ returnId, initialOrders, initialInventory, initialCatalogue }: {
  returnId: string;
  initialOrders: OrdersState;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
}) {
  const { orders, pending, feedback, mutate } = useOrdersMutation(initialOrders, initialInventory, initialCatalogue);
  const ret = orders.returns.find(r => r.id === returnId)!;
  const readOnly = ret.status === 'completed' || ret.status === 'cancelled';

  const [status, setStatus] = useState<ReturnStatus>(ret.status);
  const [internalNotes, setInternalNotes] = useState(ret.internalNotes);
  const [inspections, setInspections] = useState(ret.items.map(i => ({
    orderItemId: i.orderItemId,
    received: i.received,
    condition: i.condition,
    restockDecision: i.restockDecision,
    inspectionNotes: i.inspectionNotes,
  })));

  function updateInsp(orderItemId: string, patch: Partial<typeof inspections[number]>) {
    setInspections(prev => prev.map(row => row.orderItemId === orderItemId ? { ...row, ...patch } : row));
  }

  return <div className="inv-stack">
    <PageHeading
      title={`Return ${ret.reference}`}
      description={`Order #${ret.orderReference} · ${ret.customerName} · ${reasonMap.get(ret.reason) ?? ret.reason}`}
      back={{ href: '/admin/orders/returns', label: 'Returns' }}
      actions={<>
        <ReturnStatusBadge status={ret.status} />
        <Link className="catalog-button" href={`/admin/orders/${ret.orderId}`}>View order</Link>
        {!readOnly && <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('return-update', {
          returnId: ret.id, status, internalNotes, inspections,
        }, `Updated return ${ret.reference}.`)}>Save inspection</button>}
      </>}
    />
    <OrdersSubnav draftsCount={orders.drafts.length} />
    {feedback}

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title="Returned items & inspection" description="Restocking a received item creates an immutable return-received inventory movement.">
          {ret.items.map(item => {
            const insp = inspections.find(i => i.orderItemId === item.orderItemId)!;
            return <div key={item.orderItemId} className="ord-note" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong>{item.productName} · Size {item.size} (<code>{item.sku}</code>) × {item.quantity}</strong>
                {item.personalized && <span className="admin-status" data-tone="warning"><i aria-hidden="true" />Personalized — manual review</span>}
              </div>
              <div className="catalog-two">
                <Check label="Item physically received" checked={insp.received} onChange={received => updateInsp(item.orderItemId, { received })} />
                <Field label="Restocking decision"><select disabled={readOnly || item.inventoryApplied} value={insp.restockDecision}
                  onChange={e => updateInsp(item.orderItemId, { restockDecision: e.target.value as RestockDecision })}>
                  <option value="pending">Pending inspection</option>
                  <option value="restock">Return to sellable stock</option>
                  <option value="unavailable">Mark unavailable</option>
                  <option value="damaged">Record damaged merchandise</option>
                  <option value="none">No inventory adjustment</option>
                </select></Field>
              </div>
              <div className="catalog-two">
                <Field label="Jersey condition"><input disabled={readOnly} value={insp.condition} placeholder="e.g. Unworn, tags intact" onChange={e => updateInsp(item.orderItemId, { condition: e.target.value })} /></Field>
                <Field label="Inspection notes"><input disabled={readOnly} value={insp.inspectionNotes} onChange={e => updateInsp(item.orderItemId, { inspectionNotes: e.target.value })} /></Field>
              </div>
              {item.inventoryApplied && <small>Inventory movement already recorded for this item.</small>}
            </div>;
          })}
        </Section>
      </div>

      <aside className="catalog-form-side">
        <Section title="Return workflow & refund handoff">
          <Field label="Return status"><select disabled={readOnly} value={status} onChange={e => setStatus(e.target.value as ReturnStatus)}>
            {returnStatuses.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          {ret.explanation && <div><strong style={{ fontSize: 12 }}>Customer explanation</strong><p className="catalog-muted">{ret.explanation}</p></div>}
          <Field label="Internal notes"><textarea disabled={readOnly} rows={3} value={internalNotes} onChange={e => setInternalNotes(e.target.value)} /></Field>
          <div className="ord-note">
            <strong>Refund handoff: {ret.refundRequired ? formatPrice(ret.refundAmount) : 'No payment to refund'}</strong>
            <small>Provider refunds are processed in a subsequent payment integration phase — never simulated automatically.</small>
          </div>
        </Section>
      </aside>
    </div>
  </div>;
}
