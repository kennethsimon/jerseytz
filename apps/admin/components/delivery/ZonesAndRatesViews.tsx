'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { formatPrice } from '../../lib/commerce';
import {
  calculateDeliveryOptions,
  rateTypes,
  zoneScopes,
  type DeliveryRate,
  type DeliveryRateType,
  type DeliveryState,
  type DeliveryZone,
  type ZoneScope,
} from '../../lib/delivery/model';
import { Amount, Check, Field, PageHeading, Section } from '../catalogue/Controls';
import { Drawer } from '../inventory/InventoryShell';
import { DeliverySubnav, useDeliveryMutation } from './DeliveryViews';

const scopeLabel = new Map<string, string>(zoneScopes);
const rateTypeLabel = new Map<string, string>(rateTypes);
const formatDate = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeZone: 'Africa/Dar_es_Salaam' });

export function ZonesListing({ initialDelivery }: { initialDelivery: DeliveryState }) {
  const { delivery, pending, feedback, mutate } = useDeliveryMutation(initialDelivery);

  return <div className="inv-stack">
    <PageHeading
      title="Delivery zones"
      description="Define geographical coverage across Tanzania with deterministic specificity and priority rules."
      actions={<Link className="catalog-button catalog-primary" href="/admin/delivery/zones/new"><Plus size={15} />Create zone</Link>}
    />
    <DeliverySubnav />
    {feedback}

    <section className="admin-panel catalog-table-panel">
      {delivery.zones.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Zone</th><th>Coverage</th><th>Methods</th><th className="inv-num">Starting rate</th>
            <th className="inv-num">Priority</th><th>Status</th><th>Updated</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {delivery.zones.map(z => {
              const zoneRates = delivery.rates.filter(r => r.zoneId === z.id && r.active);
              const minRate = zoneRates.length ? Math.min(...zoneRates.map(r => r.rateType === 'free' ? 0 : r.amount)) : null;
              const coverage = z.scope === 'country' ? 'All Tanzania'
                : z.scope === 'regions' ? z.regions.join(', ')
                  : z.scope === 'districts' ? z.districts.join(', ') : z.wards.join(', ');
              return <tr key={z.id}>
                <th scope="row"><Link className="catalog-link" href={`/admin/delivery/zones/${z.id}`}>{z.name}</Link></th>
                <td>{coverage || scopeLabel.get(z.scope)}</td>
                <td>{z.methods.join(', ') || '—'}</td>
                <td className="inv-num">{minRate !== null ? (minRate === 0 ? 'Free' : formatPrice(minRate)) : 'No rates'}</td>
                <td className="inv-num">{z.priority}</td>
                <td><span className="admin-status" data-tone={z.active ? 'success' : 'neutral'}><i aria-hidden="true" />{z.active ? 'Active' : 'Disabled'}</span></td>
                <td>{formatDate.format(new Date(z.updatedAt))}</td>
                <td>
                  <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
                    <Link className="catalog-button" href={`/admin/delivery/zones/${z.id}`}>Edit</Link>
                    <button type="button" className="catalog-button" disabled={pending} onClick={() => void mutate('zone-duplicate', { zoneId: z.id }, 'Zone duplicated (disabled).')}>Duplicate</button>
                    <button type="button" className="catalog-button catalog-text-danger" disabled={pending} onClick={() => void mutate('zone-delete', { zoneId: z.id }, 'Zone deleted.')}><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No delivery zones configured</strong>
        <p>Create zones for Dar es Salaam, mainland regions, or Zanzibar and assign explicit TZS rates.</p>
        <Link className="catalog-button catalog-primary" href="/admin/delivery/zones/new">Create delivery zone</Link>
      </div>}
    </section>
  </div>;
}

export function ZoneForm({ initialDelivery, existing }: { initialDelivery: DeliveryState; existing?: DeliveryZone }) {
  const router = useRouter();
  const { pending, feedback, mutate } = useDeliveryMutation(initialDelivery);
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [scope, setScope] = useState<ZoneScope>(existing?.scope ?? 'regions');
  const [regionsText, setRegionsText] = useState(existing?.regions.join(', ') ?? '');
  const [districtsText, setDistrictsText] = useState(existing?.districts.join(', ') ?? '');
  const [wardsText, setWardsText] = useState(existing?.wards.join(', ') ?? '');
  const [priority, setPriority] = useState<number | null>(existing?.priority ?? 10);
  const [active, setActive] = useState(existing?.active ?? true);
  const [methodsText, setMethodsText] = useState(existing?.methods.join(', ') ?? 'Standard delivery');
  const [instructions, setInstructions] = useState(existing?.instructions ?? '');

  async function save() {
    const res = await mutate('zone-save', {
      id: existing?.id,
      name, description, scope,
      regions: regionsText.split(','),
      districts: districtsText.split(','),
      wards: wardsText.split(','),
      priority: priority ?? 0,
      active,
      methods: methodsText.split(','),
      instructions,
    }, existing ? 'Delivery zone updated.' : 'Delivery zone created.');
    if (res.ok) router.push('/admin/delivery/zones');
  }

  return <div className="inv-stack">
    <PageHeading
      title={existing ? `Edit zone · ${existing.name}` : 'Create delivery zone'}
      description="More specific geographical scopes (wards > districts > regions > country) take precedence. Overlapping zones at the same scope require distinct priorities."
      back={{ href: '/admin/delivery/zones', label: 'Delivery zones' }}
      actions={<>
        <Link className="catalog-button" href="/admin/delivery/zones">Cancel</Link>
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void save()}>
          {pending ? 'Saving…' : 'Save zone'}
        </button>
      </>}
    />
    <DeliverySubnav />
    {feedback}

    <Section title="Zone definition">
      <div className="catalog-two">
        <Field label="Zone name"><input required value={name} placeholder="e.g. Dar es Salaam Metro" onChange={e => setName(e.target.value)} /></Field>
        <Field label="Geographical scope"><select value={scope} onChange={e => setScope(e.target.value as ZoneScope)}>
          {zoneScopes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
      </div>
      {scope === 'regions' && <Field label="Regions (comma-separated)"><input value={regionsText} placeholder="e.g. Dar es Salaam, Pwani" onChange={e => setRegionsText(e.target.value)} /></Field>}
      {scope === 'districts' && <Field label="Districts (comma-separated)"><input value={districtsText} placeholder="e.g. Kinondoni, Ilala, Ubungo" onChange={e => setDistrictsText(e.target.value)} /></Field>}
      {scope === 'wards' && <Field label="Wards / Shehias (comma-separated)"><input value={wardsText} placeholder="e.g. Msasani, Mikocheni" onChange={e => setWardsText(e.target.value)} /></Field>}
      <div className="catalog-two">
        <Amount label="Priority (higher wins ties)" value={priority} onChange={setPriority} />
        <Field label="Available methods (comma-separated)"><input value={methodsText} onChange={e => setMethodsText(e.target.value)} /></Field>
      </div>
      <Field label="Description"><textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} /></Field>
      <Field label="Customer-facing instructions"><textarea rows={2} value={instructions} onChange={e => setInstructions(e.target.value)} /></Field>
      <Check label="Zone is active" checked={active} onChange={setActive} />
    </Section>
  </div>;
}

export function RatesAndTesterView({ initialDelivery }: { initialDelivery: DeliveryState }) {
  const { delivery, pending, feedback, mutate } = useDeliveryMutation(initialDelivery);
  const [editing, setEditing] = useState<Omit<DeliveryRate, 'id' | 'updatedAt'> & { id?: string }>();

  // Interactive Rate Testing Tool state
  const [testRegion, setTestRegion] = useState('Dar es Salaam');
  const [testDistrict, setTestDistrict] = useState('Kinondoni');
  const [testWard, setTestWard] = useState('');
  const [testSubtotal, setTestSubtotal] = useState<number | null>(130000);
  const [testQty, setTestQty] = useState<number | null>(2);

  const testResult = calculateDeliveryOptions(delivery, {
    region: testRegion,
    district: testDistrict,
    ward: testWard,
    subtotal: testSubtotal ?? 0,
    quantity: testQty ?? 1,
  });

  const zoneMap = new Map(delivery.zones.map(z => [z.id, z.name]));

  return <div className="inv-stack">
    <PageHeading
      title="Delivery rates & testing tool"
      description="Configure flat, free, order-value, and quantity delivery rates and preview exact calculations before publishing."
      actions={<button type="button" className="catalog-button catalog-primary" disabled={!delivery.zones.length} onClick={() => setEditing({
        name: '', zoneId: delivery.zones[0]?.id ?? '', method: 'Standard delivery', rateType: 'flat', amount: 5000,
        minOrderValue: null, maxOrderValue: null, minQuantity: null, maxQuantity: null, estimate: '', active: true,
      })}><Plus size={15} />Add delivery rate</button>}
    />
    <DeliverySubnav />
    {feedback}

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <section className="admin-panel catalog-table-panel">
          {delivery.rates.length ? <div className="admin-table-scroll">
            <table className="admin-table catalog-table">
              <thead><tr><th>Rate</th><th>Zone</th><th>Method</th><th>Rule</th><th className="inv-num">Amount</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {delivery.rates.map(r => <tr key={r.id}>
                  <th scope="row"><strong>{r.name}</strong>{r.estimate && <><br /><small className="catalog-muted">{r.estimate}</small></>}</th>
                  <td>{zoneMap.get(r.zoneId) ?? 'Unknown'}</td>
                  <td>{r.method}</td>
                  <td>{rateTypeLabel.get(r.rateType) ?? r.rateType}</td>
                  <td className="inv-num"><strong>{r.rateType === 'free' ? 'Free' : formatPrice(r.amount)}</strong></td>
                  <td><span className="admin-status" data-tone={r.active ? 'success' : 'neutral'}><i aria-hidden="true" />{r.active ? 'Active' : 'Inactive'}</span></td>
                  <td>
                    <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
                      <button type="button" className="catalog-button" onClick={() => setEditing({ ...r })}>Edit</button>
                      <button type="button" className="catalog-button catalog-text-danger" disabled={pending} onClick={() => void mutate('rate-delete', { rateId: r.id }, 'Rate deleted.')}><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div> : <div className="admin-empty catalog-empty">
            <strong>No delivery rates configured</strong>
            <p>{delivery.zones.length ? 'Add flat, free, or threshold-based rates to your delivery zones.' : 'Create at least one delivery zone first.'}</p>
          </div>}
        </section>
      </div>

      <aside className="catalog-form-side">
        <Section title="Delivery rate testing tool" description="Preview deterministic zone matching and eligible rates without creating an order.">
          <Field label="Region"><input value={testRegion} onChange={e => setTestRegion(e.target.value)} /></Field>
          <Field label="District"><input value={testDistrict} onChange={e => setTestDistrict(e.target.value)} /></Field>
          <Field label="Ward / Shehia (optional)"><input value={testWard} onChange={e => setTestWard(e.target.value)} /></Field>
          <div className="catalog-two">
            <Amount label="Subtotal (TZS)" value={testSubtotal} onChange={setTestSubtotal} />
            <Amount label="Quantity" value={testQty} onChange={setTestQty} />
          </div>
          <div className="ord-note" style={{ display: 'grid', gap: 6 }}>
            <strong>Matched zone: {testResult.matchedZone ? testResult.matchedZone.name : 'None (delivery unavailable)'}</strong>
            {testResult.eligible.map(opt => <div key={opt.rate.id} style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{opt.rate.name} ({opt.rate.method})</span>
              <strong>{opt.charge === 0 ? 'Free' : formatPrice(opt.charge)}</strong>
            </div>)}
            {testResult.ineligible.map(opt => <div key={opt.rate.id} className="catalog-muted">
              {opt.rate.name}: {opt.ineligibleReason}
            </div>)}
          </div>
        </Section>
      </aside>
    </div>

    {editing && <Drawer
      title={editing.id ? 'Edit delivery rate' : 'Create delivery rate'}
      onClose={() => setEditing(undefined)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => setEditing(undefined)}>Cancel</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={async () => {
          const res = await mutate('rate-save', editing, 'Delivery rate saved.');
          if (res.ok) setEditing(undefined);
        }}>Save rate</button>
      </>}
    >
      <Field label="Rate name"><input required value={editing.name} placeholder="e.g. Same-day Kinondoni" onChange={e => setEditing({ ...editing, name: e.target.value })} /></Field>
      <Field label="Delivery zone"><select value={editing.zoneId} onChange={e => setEditing({ ...editing, zoneId: e.target.value })}>
        {delivery.zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}
      </select></Field>
      <div className="catalog-two">
        <Field label="Delivery method"><input value={editing.method} onChange={e => setEditing({ ...editing, method: e.target.value })} /></Field>
        <Field label="Rate type"><select value={editing.rateType} onChange={e => setEditing({ ...editing, rateType: e.target.value as DeliveryRateType })}>
          {rateTypes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
      </div>
      {editing.rateType !== 'free' && <Amount label="Amount (TZS)" value={editing.amount} onChange={v => setEditing({ ...editing, amount: v ?? 0 })} />}
      <div className="catalog-two">
        <Amount label="Min subtotal (optional)" value={editing.minOrderValue} optional onChange={minOrderValue => setEditing({ ...editing, minOrderValue })} />
        <Amount label="Max subtotal (optional)" value={editing.maxOrderValue} optional onChange={maxOrderValue => setEditing({ ...editing, maxOrderValue })} />
        <Amount label="Min quantity (optional)" value={editing.minQuantity} optional onChange={minQuantity => setEditing({ ...editing, minQuantity })} />
        <Amount label="Max quantity (optional)" value={editing.maxQuantity} optional onChange={maxQuantity => setEditing({ ...editing, maxQuantity })} />
      </div>
      <Field label="Estimated delivery range (optional)"><input value={editing.estimate} placeholder="e.g. 1–2 business days" onChange={e => setEditing({ ...editing, estimate: e.target.value })} /></Field>
      <Check label="Rate is active" checked={editing.active} onChange={active => setEditing({ ...editing, active })} />
    </Drawer>}
  </div>;
}
