'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AlertTriangle, Plus, Printer, Trash2 } from 'lucide-react';
import { formatPrice } from '../../lib/commerce';
import type { OrdersState } from '../../lib/orders/model';
import {
  exceptionReasons,
  providerTypes,
  shipmentStatuses,
  summarizeDelivery,
  type DeliveryExceptionReason,
  type DeliveryProvider,
  type DeliveryProviderType,
  type DeliverySettings,
  type DeliveryState,
  type ShipmentStatus,
} from '../../lib/delivery/model';
import { Amount, Check, ConfirmDialog, Field, PageHeading, Section } from '../catalogue/Controls';
import { Drawer } from '../inventory/InventoryShell';

const statusLabel = new Map<string, string>(shipmentStatuses);
const providerTypeLabel = new Map<string, string>(providerTypes);
const formatDateTime = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' });

export function DeliverySubnav({ exceptionCount }: { exceptionCount?: number }) {
  const path = usePathname();
  const items = [
    { href: '/admin/delivery', label: 'Overview', exact: true },
    { href: '/admin/delivery/shipments', label: 'Shipments', badge: exceptionCount },
    { href: '/admin/delivery/zones', label: 'Zones' },
    { href: '/admin/delivery/rates', label: 'Rates & tester' },
    { href: '/admin/delivery/providers', label: 'Providers' },
    { href: '/admin/delivery/settings', label: 'Settings' },
  ];
  return <nav className="inv-subnav no-print" aria-label="Delivery sections">
    {items.map(item => {
      const active = item.exact ? path === item.href : path === item.href || path.startsWith(item.href + '/');
      return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}>
        {item.label}
        {item.badge !== undefined && item.badge > 0 && <span className="inv-subnav-badge">{item.badge}</span>}
      </Link>;
    })}
  </nav>;
}

export function ShipmentBadge({ status }: { status: ShipmentStatus }) {
  const tone = status === 'delivered' ? 'success'
    : status === 'failed' || status === 'returned-to-sender' || status === 'delivery-attempted' ? 'danger'
      : status === 'cancelled' || status === 'pending' ? 'neutral' : 'info';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{statusLabel.get(status) ?? status}</span>;
}

export function useDeliveryMutation(initial: DeliveryState) {
  const [delivery, setDelivery] = useState(initial);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const router = useRouter();

  async function mutate(action: string, payload: unknown, successMessage: string) {
    if (pending) return { ok: false as const };
    setPending(true);
    setNotice(undefined);
    try {
      const response = await fetch('/admin-api/delivery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: delivery.revision, action, payload }),
      });
      const result = await response.json();
      if (!response.ok) {
        setNotice({ text: result.error || 'Delivery update failed.', error: true });
        return { ok: false as const, error: result.error as string };
      }
      setDelivery(result.delivery);
      setNotice({ text: successMessage });
      router.refresh();
      return { ok: true as const, delivery: result.delivery as DeliveryState, meta: result.meta as Record<string, string> | undefined };
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : 'Delivery update failed.', error: true });
      return { ok: false as const };
    } finally {
      setPending(false);
    }
  }

  const feedback = notice && <div className={`catalog-feedback ${notice.error ? 'catalog-alert' : ''}`} role={notice.error ? 'alert' : 'status'}>{notice.text}</div>;
  return { delivery, pending, feedback, mutate };
}

export function DeliveryShipmentsView({ initialDelivery, initialOrders, heading = 'Delivery' }: {
  initialDelivery: DeliveryState;
  initialOrders: OrdersState;
  heading?: string;
}) {
  const router = useRouter();
  const { delivery, pending, feedback, mutate } = useDeliveryMutation(initialDelivery);
  const [statusFilter, setStatusFilter] = useState('');
  const [regionFilter, setRegionFilter] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [orderId, setOrderId] = useState(initialOrders.orders[0]?.id ?? '');
  const [providerId, setProviderId] = useState('');
  const [trackingRef, setTrackingRef] = useState('');
  const [estimate, setEstimate] = useState('');

  const summary = summarizeDelivery(delivery);
  const filtered = delivery.shipments.filter(s => {
    if (statusFilter && s.status !== statusFilter) return false;
    if (regionFilter && !s.address.region.toLowerCase().includes(regionFilter.toLowerCase())) return false;
    if (providerFilter && s.providerId !== providerFilter) return false;
    return true;
  });

  return <div className="inv-stack">
    <PageHeading
      title={heading}
      description="Manage shipments, dispatch progress, delivery exceptions, and delivery notes."
      actions={<>
        <Link className="catalog-button" href="/admin/fulfillment">Fulfillment queue</Link>
        <button type="button" className="catalog-button catalog-primary" disabled={!initialOrders.orders.length} onClick={() => setCreateOpen(true)}>
          <Plus size={15} />Create shipment
        </button>
      </>}
    />
    <DeliverySubnav exceptionCount={summary.exceptions} />
    {feedback}

    <dl className="inv-summary" aria-label="Delivery summary">
      <div className="inv-stat"><dt>Awaiting dispatch</dt><dd>{summary.awaitingDispatch}</dd></div>
      <div className="inv-stat"><dt>Ready to dispatch</dt><dd>{summary.readyToDispatch}</dd></div>
      <div className="inv-stat"><dt>In transit</dt><dd>{summary.inTransit}</dd></div>
      <div className="inv-stat"><dt>Out for delivery</dt><dd>{summary.outForDelivery}</dd></div>
      <div className="inv-stat"><dt>Delivered</dt><dd>{summary.delivered}</dd></div>
      <div className="inv-stat"><dt>Delivery exceptions</dt><dd>{summary.exceptions}</dd></div>
    </dl>

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-filters" style={{ paddingTop: 12 }}>
        <Field label="Status"><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All</option>{shipmentStatuses.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Region"><input value={regionFilter} placeholder="e.g. Dar es Salaam" onChange={e => setRegionFilter(e.target.value)} /></Field>
        <Field label="Provider"><select value={providerFilter} onChange={e => setProviderFilter(e.target.value)}>
          <option value="">All providers</option>{delivery.providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></Field>
      </div>

      {filtered.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Shipment</th><th>Order</th><th>Customer</th><th>Destination</th><th>Method</th>
            <th>Provider</th><th>Status</th><th>Dispatched</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {filtered.map(s => <tr key={s.id}>
              <th scope="row"><Link className="catalog-link" href={`/admin/delivery/shipments/${s.id}`}><code>{s.reference}</code></Link></th>
              <td><Link href={`/admin/orders/${s.orderId}`}>#{s.orderReference}</Link></td>
              <td>{s.customerName}</td>
              <td>{[s.address.district, s.address.region].filter(Boolean).join(', ') || '—'}</td>
              <td>{s.deliveryMethod}</td>
              <td>{s.providerName}</td>
              <td><ShipmentBadge status={s.status} /></td>
              <td>{s.dispatchedAt ? formatDateTime.format(new Date(s.dispatchedAt)) : '—'}</td>
              <td><Link className="catalog-button" href={`/admin/delivery/shipments/${s.id}`}>Manage</Link></td>
            </tr>)}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No shipments recorded</strong>
        <p>Create a shipment from an open order to track dispatch, transit, exceptions, and proof of delivery.</p>
      </div>}
    </section>

    {createOpen && <Drawer
      title="Create shipment"
      onClose={() => setCreateOpen(false)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => setCreateOpen(false)}>Cancel</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending || !orderId} onClick={async () => {
          const res = await mutate('shipment-create', {
            orderId, providerId: providerId || undefined, trackingReference: trackingRef, estimatedDelivery: estimate,
          }, 'Shipment created.');
          if (res.ok && res.meta?.shipmentId) { setCreateOpen(false); router.push(`/admin/delivery/shipments/${res.meta.shipmentId}`); }
        }}>{pending ? 'Creating…' : 'Create shipment'}</button>
      </>}
    >
      <p className="catalog-muted">Shipments track physical courier progress without duplicating inventory deductions performed by Fulfillment.</p>
      <Field label="Order"><select value={orderId} onChange={e => setOrderId(e.target.value)}>
        {initialOrders.orders.filter(o => o.status !== 'cancelled' && o.status !== 'archived').map(o => <option key={o.id} value={o.id}>#{o.reference} · {o.address.region || 'No region'}</option>)}
      </select></Field>
      <Field label="Delivery provider (optional)"><select value={providerId} onChange={e => setProviderId(e.target.value)}>
        <option value="">Unassigned</option>{delivery.providers.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></Field>
      <Field label="Tracking reference (optional)"><input value={trackingRef} placeholder="e.g. TRK-DSM-01" onChange={e => setTrackingRef(e.target.value)} /></Field>
      <Field label="Configured estimate (optional)"><input value={estimate} placeholder="e.g. 1–2 business days" onChange={e => setEstimate(e.target.value)} /></Field>
    </Drawer>}
  </div>;
}

export function ShipmentDetailView({ shipmentId, initialDelivery }: { shipmentId: string; initialDelivery: DeliveryState }) {
  const { delivery, pending, feedback, mutate } = useDeliveryMutation(initialDelivery);
  const shipment = delivery.shipments.find(s => s.id === shipmentId)!;

  const [providerId, setProviderId] = useState(shipment.providerId);
  const [trackingRef, setTrackingRef] = useState(shipment.trackingReference);
  const [podRecipient, setPodRecipient] = useState(shipment.customerName);
  const [podNotes, setPodNotes] = useState('');
  const [excOpen, setExcOpen] = useState(false);
  const [excReason, setExcReason] = useState<DeliveryExceptionReason>('customer-unavailable');
  const [excNotes, setExcNotes] = useState('');
  const [excNext, setExcNext] = useState('');

  return <div className="inv-stack">
    <div className="no-print">
      <PageHeading
        title={`Shipment ${shipment.reference}`}
        description={`Order #${shipment.orderReference} · ${shipment.providerName} · ${shipment.deliveryMethod}`}
        back={{ href: '/admin/delivery/shipments', label: 'Shipments' }}
        actions={<>
          <ShipmentBadge status={shipment.status} />
          <Link className="catalog-button" href={`/admin/orders/${shipment.orderId}`}>View order</Link>
          <button type="button" className="catalog-button" onClick={() => window.print()}><Printer size={15} />Print delivery note</button>
          {shipment.status === 'pending' && <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('shipment-transition', { shipmentId: shipment.id, nextStatus: 'dispatched', providerId, trackingReference: trackingRef }, 'Shipment dispatched.')}>Record dispatch</button>}
          {shipment.status === 'dispatched' && <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('shipment-transition', { shipmentId: shipment.id, nextStatus: 'out-for-delivery' }, 'Marked out for delivery.')}>Out for delivery</button>}
          {['dispatched', 'in-transit', 'out-for-delivery', 'delivery-attempted'].includes(shipment.status) && <>
            <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('shipment-transition', { shipmentId: shipment.id, nextStatus: 'delivered', proofOfDelivery: { recipient: podRecipient, notes: podNotes } }, 'Delivery confirmed.')}>Confirm delivery</button>
            <button type="button" className="catalog-button catalog-text-danger" onClick={() => setExcOpen(true)}><AlertTriangle size={14} />Record exception</button>
          </>}
        </>}
      />
    </div>
    <DeliverySubnav />
    {feedback}

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <article className="ord-slip" style={{ maxWidth: 'none', margin: 0 }}>
          <header className="ord-slip-head">
            <div>
              <div className="ord-slip-brand">JerseyTZ<span>.</span></div>
              <p style={{ fontSize: 12, color: '#52525b' }}>Delivery Note · Shipment {shipment.reference}</p>
            </div>
            <div style={{ textAlign: 'right', fontSize: 12 }}>
              <strong>Order #{shipment.orderReference}</strong>
              <div>{shipment.dispatchedAt ? `Dispatched ${formatDateTime.format(new Date(shipment.dispatchedAt))}` : 'Pending dispatch'}</div>
              {shipment.trackingReference && <div>Tracking: <code>{shipment.trackingReference}</code></div>}
            </div>
          </header>

          <div className="ord-slip-grid">
            <div>
              <strong>Recipient &amp; Address</strong>
              <div>{shipment.customerName}</div>
              <div>{[shipment.address.street, shipment.address.ward, shipment.address.district, shipment.address.region].filter(Boolean).join(', ') || '—'}</div>
              {shipment.address.building && <div>{shipment.address.building}</div>}
              {shipment.address.landmark && <div>Landmark: {shipment.address.landmark}</div>}
            </div>
            <div>
              <strong>Delivery details</strong>
              <div>Method: {shipment.deliveryMethod}</div>
              <div>Provider: {shipment.providerName}</div>
              <div>Fee snapshot: {formatPrice(shipment.deliveryFee)}</div>
              {shipment.address.instructions && <div>Instructions: {shipment.address.instructions}</div>}
            </div>
          </div>

          <table className="ord-slip-table">
            <thead><tr><th>Jersey</th><th>Size</th><th>SKU</th><th>Personalization</th><th className="inv-num">Qty</th></tr></thead>
            <tbody>
              {shipment.items.map(i => <tr key={i.orderItemId}>
                <td><strong>{i.productName}</strong></td>
                <td>{i.size}</td>
                <td><code>{i.sku}</code></td>
                <td>{i.personalization ?? 'None'}</td>
                <td className="inv-num"><strong>{i.quantity}</strong></td>
              </tr>)}
            </tbody>
          </table>

          <div style={{ fontSize: 12, borderTop: '1px solid #d4d4d8', paddingTop: 10 }}>
            <strong>Delivery confirmation:</strong>{' '}
            {shipment.proofOfDelivery
              ? `Received by ${shipment.proofOfDelivery.recipient} on ${formatDateTime.format(new Date(shipment.proofOfDelivery.deliveredAt))}. ${shipment.proofOfDelivery.notes}`
              : 'Recipient name: ________________________  Signature: ________________________  Date: ____________'}
          </div>
        </article>

        <Section title="Delivery timeline">
          <ul className="ord-timeline">
            {shipment.events.map(ev => <li key={ev.id}><span className="ord-dot" aria-hidden="true" /><div><strong>{ev.title}</strong>{ev.detail && <p>{ev.detail}</p>}<small>{formatDateTime.format(new Date(ev.at))} · {ev.actor}</small></div></li>)}
          </ul>
        </Section>
      </div>

      <aside className="catalog-form-side no-print">
        <Section title="Provider & tracking">
          <Field label="Assigned provider"><select value={providerId} onChange={e => setProviderId(e.target.value)}>
            <option value="">Unassigned</option>{delivery.providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></Field>
          <Field label="Tracking reference"><input value={trackingRef} onChange={e => setTrackingRef(e.target.value)} /></Field>
          <Field label="Proof-of-delivery recipient"><input value={podRecipient} onChange={e => setPodRecipient(e.target.value)} /></Field>
          <Field label="Delivery notes"><textarea rows={2} value={podNotes} onChange={e => setPodNotes(e.target.value)} /></Field>
        </Section>

        {shipment.exceptions.length > 0 && <Section title="Recorded exceptions">
          {shipment.exceptions.map(ex => <div key={ex.id} className="catalog-alert">
            <strong>{ex.reason}</strong><p>{ex.notes}</p>
            {ex.nextAttemptDate && <small>Next attempt: {ex.nextAttemptDate}</small>}
          </div>)}
        </Section>}
      </aside>
    </div>

    {excOpen && <ConfirmDialog
      title={`Record delivery exception · ${shipment.reference}`}
      action="Record exception"
      danger
      cancel={() => setExcOpen(false)}
      confirm={async () => {
        const res = await mutate('shipment-exception', { shipmentId: shipment.id, reason: excReason, notes: excNotes, nextAttemptDate: excNext }, 'Delivery exception recorded.');
        if (res.ok) { setExcOpen(false); setExcNotes(''); }
      }}
      pending={pending}
    >
      <Field label="Exception reason"><select value={excReason} onChange={e => setExcReason(e.target.value as DeliveryExceptionReason)}>
        {exceptionReasons.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select></Field>
      <Field label="Notes"><textarea required rows={3} value={excNotes} onChange={e => setExcNotes(e.target.value)} /></Field>
      <Field label="Next attempt date (optional)"><input type="date" value={excNext} onChange={e => setExcNext(e.target.value)} /></Field>
    </ConfirmDialog>}
  </div>;
}

export function ProvidersView({ initialDelivery }: { initialDelivery: DeliveryState }) {
  const { delivery, pending, feedback, mutate } = useDeliveryMutation(initialDelivery);
  const [editing, setEditing] = useState<Omit<DeliveryProvider, 'id' | 'updatedAt'> & { id?: string }>();

  return <div className="inv-stack">
    <PageHeading
      title="Delivery providers"
      description="Manage internal delivery riders, independent couriers, and 3PL partners (manual tracking until integrated)."
      actions={<button type="button" className="catalog-button catalog-primary" onClick={() => setEditing({
        name: '', type: 'courier', contactPerson: '', contactInfo: '', zoneIds: [], trackingUrlTemplate: '', active: true, notes: '',
      })}><Plus size={15} />Add provider</button>}
    />
    <DeliverySubnav />
    {feedback}

    <section className="admin-panel catalog-table-panel">
      {delivery.providers.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr><th>Provider</th><th>Type</th><th>Coverage</th><th className="inv-num">Active shipments</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {delivery.providers.map(p => {
              const activeCount = delivery.shipments.filter(s => s.providerId === p.id && !['delivered', 'cancelled'].includes(s.status)).length;
              return <tr key={p.id}>
                <th scope="row"><strong>{p.name}</strong></th>
                <td>{providerTypeLabel.get(p.type) ?? p.type}</td>
                <td>{p.zoneIds.length ? `${p.zoneIds.length} zone(s)` : 'All zones'}</td>
                <td className="inv-num">{activeCount}</td>
                <td><span className="admin-status" data-tone={p.active ? 'success' : 'neutral'}><i aria-hidden="true" />{p.active ? 'Active' : 'Inactive'}</span></td>
                <td>
                  <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
                    <button type="button" className="catalog-button" onClick={() => setEditing({ ...p })}>Edit</button>
                    <button type="button" className="catalog-button catalog-text-danger" disabled={pending} onClick={() => void mutate('provider-delete', { providerId: p.id }, 'Provider deleted.')}><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No delivery providers configured</strong>
        <p>Add an internal delivery team or courier partner to assign shipments.</p>
      </div>}
    </section>

    {editing && <Drawer
      title={editing.id ? 'Edit delivery provider' : 'Add delivery provider'}
      onClose={() => setEditing(undefined)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => setEditing(undefined)}>Cancel</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={async () => {
          const res = await mutate('provider-save', editing, 'Provider saved.');
          if (res.ok) setEditing(undefined);
        }}>Save provider</button>
      </>}
    >
      <Field label="Provider name"><input required value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></Field>
      <Field label="Type"><select value={editing.type} onChange={e => setEditing({ ...editing, type: e.target.value as DeliveryProviderType })}>
        {providerTypes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select></Field>
      <Field label="Contact person (internal only)"><input value={editing.contactPerson} onChange={e => setEditing({ ...editing, contactPerson: e.target.value })} /></Field>
      <Field label="Contact info (internal only)"><input value={editing.contactInfo} onChange={e => setEditing({ ...editing, contactInfo: e.target.value })} /></Field>
      <Field label="Tracking URL template (optional)"><input value={editing.trackingUrlTemplate} placeholder="https://example.com/track/{{tracking}}" onChange={e => setEditing({ ...editing, trackingUrlTemplate: e.target.value })} /></Field>
      <Check label="Active provider" checked={editing.active} onChange={active => setEditing({ ...editing, active })} />
      <Field label="Internal notes"><textarea rows={2} value={editing.notes} onChange={e => setEditing({ ...editing, notes: e.target.value })} /></Field>
    </Drawer>}
  </div>;
}

export function DeliverySettingsView({ initialDelivery }: { initialDelivery: DeliveryState }) {
  const { delivery, pending, feedback, mutate } = useDeliveryMutation(initialDelivery);
  const [settings, setSettings] = useState<DeliverySettings>(delivery.settings);

  return <div className="inv-stack">
    <PageHeading
      title="Delivery settings"
      description="Configure default delivery methods, preparation estimates, and customer pickup (disabled until verified store details exist)."
      actions={<button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('settings-save', settings, 'Delivery settings saved.')}>
        {pending ? 'Saving…' : 'Save settings'}
      </button>}
    />
    <DeliverySubnav />
    {feedback}

    <Section title="Preparation & delivery defaults">
      <div className="catalog-three">
        <Field label="Default delivery method"><input value={settings.defaultMethod} onChange={e => setSettings(s => ({ ...s, defaultMethod: e.target.value }))} /></Field>
        <Amount label="Dispatch prep days" value={settings.prepDays} onChange={v => setSettings(s => ({ ...s, prepDays: v ?? 0 }))} />
        <Amount label="Personalization extra days" value={settings.personalizationExtraDays} onChange={v => setSettings(s => ({ ...s, personalizationExtraDays: v ?? 0 }))} />
      </div>
      <Field label="Default customer delivery instructions"><textarea rows={2} value={settings.defaultInstructions} onChange={e => setSettings(s => ({ ...s, defaultInstructions: e.target.value }))} /></Field>
      <Field label="Delivery exception handling guidance"><textarea rows={2} value={settings.exceptionGuidance} onChange={e => setSettings(s => ({ ...s, exceptionGuidance: e.target.value }))} /></Field>
    </Section>

    <Section title="Customer pickup" description="Remains disabled until a verified store address and pickup hours are configured.">
      <Check label="Enable customer pickup" checked={settings.pickupEnabled} onChange={pickupEnabled => setSettings(s => ({ ...s, pickupEnabled }))} />
      {settings.pickupEnabled && <>
        <div className="catalog-two">
          <Field label="Pickup location"><input required value={settings.pickupLocation} onChange={e => setSettings(s => ({ ...s, pickupLocation: e.target.value }))} /></Field>
          <Field label="Pickup hours"><input required value={settings.pickupHours} placeholder="e.g. Mon–Sat, 09:00–18:00" onChange={e => setSettings(s => ({ ...s, pickupHours: e.target.value }))} /></Field>
        </div>
        <Field label="Pickup contact"><input value={settings.pickupContact} onChange={e => setSettings(s => ({ ...s, pickupContact: e.target.value }))} /></Field>
        <Field label="Pickup instructions"><textarea rows={2} value={settings.pickupInstructions} onChange={e => setSettings(s => ({ ...s, pickupInstructions: e.target.value }))} /></Field>
      </>}
    </Section>
  </div>;
}
