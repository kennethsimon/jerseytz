'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { formatPrice, sizes } from '../../lib/commerce';
import type { Catalogue } from '../../lib/catalogue/model';
import type { OrdersState } from '../../lib/orders/model';
import {
  computeCustomerStats,
  customerDisplayName,
  customerOrdersFor,
  customerStatuses,
  customerTypes,
  type CustomerRecord,
  type CustomersState,
  type CustomerStatus,
  type CustomerType,
  type SavedAddress,
} from '../../lib/customers/model';
import { Check, Field, PageHeading, Section } from '../catalogue/Controls';
import { Drawer } from '../inventory/InventoryShell';
import { FulfillmentStatusBadge, PaymentStatusBadge } from '../orders/OrdersShell';
import { CustomersSubnav, CustomerStatusBadge, TicketStatusBadge, useCustomersMutation } from './CustomersShell';

const formatDateTime = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' });

export function CustomerForm({ initialCustomers, catalogue, existing }: {
  initialCustomers: CustomersState;
  catalogue: Catalogue;
  existing?: CustomerRecord;
}) {
  const router = useRouter();
  const { pending, feedback, duplicates, mutate } = useCustomersMutation(initialCustomers);
  const [firstName, setFirstName] = useState(existing?.firstName ?? '');
  const [lastName, setLastName] = useState(existing?.lastName ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [email, setEmail] = useState(existing?.email ?? '');
  const [type, setType] = useState<CustomerType>(existing?.type ?? 'guest');
  const [status, setStatus] = useState<CustomerStatus>(existing?.status ?? 'active');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'sw'>(existing?.preferences.preferredLanguage ?? 'en');
  const [favouriteClubId, setFavouriteClubId] = useState(existing?.preferences.favouriteClubId ?? '');
  const [favouriteNationalTeamId, setFavouriteNationalTeamId] = useState(existing?.preferences.favouriteNationalTeamId ?? '');
  const [preferredSize, setPreferredSize] = useState(existing?.preferences.preferredSize ?? '');
  const [preferredBrandId, setPreferredBrandId] = useState(existing?.preferences.preferredBrandId ?? '');
  const [tags, setTags] = useState(existing?.tags.join(', ') ?? '');
  const [initialNote, setInitialNote] = useState('');
  const [region, setRegion] = useState('');
  const [district, setDistrict] = useState('');
  const [street, setStreet] = useState('');
  const [marketingEmail, setMarketingEmail] = useState(existing?.consent.marketingEmail ?? false);
  const [marketingSms, setMarketingSms] = useState(existing?.consent.marketingSms ?? false);

  const clubs = catalogue.teams.filter(t => t.type === 'club');
  const nationals = catalogue.teams.filter(t => t.type === 'national');

  async function submit(allowDuplicate = false) {
    const res = await mutate('customer-save', {
      id: existing?.id,
      firstName, lastName, phone, email, type, status, preferredLanguage,
      favouriteClubId, favouriteNationalTeamId, preferredSize, preferredBrandId,
      tags: tags.split(','),
      initialNote,
      ...(!existing && (region || street) ? {
        address: { label: 'Home', recipient: `${firstName} ${lastName}`.trim(), phone, region, district, ward: '', street, building: '', landmark: '', instructions: '' },
      } : {}),
      consent: { marketingEmail, marketingSms },
      allowDuplicate,
    }, existing ? 'Customer updated.' : 'Customer created.');
    if (res.ok && res.meta?.customerId) router.push(`/admin/customers/${res.meta.customerId}`);
  }

  return <div className="inv-stack crm-workspace">
    <PageHeading
      title={existing ? `Edit ${customerDisplayName(existing)}` : 'Create customer'}
      description="Tanzanian phone numbers are normalized to +255 format. Potential duplicates are flagged before saving."
      back={{ href: existing ? `/admin/customers/${existing.id}` : '/admin/customers', label: existing ? customerDisplayName(existing) : 'Customers' }}
      actions={<>
        <Link className="catalog-button" href="/admin/customers">Cancel</Link>
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void submit(false)}>
          {pending ? 'Saving…' : existing ? 'Save changes' : 'Create customer'}
        </button>
      </>}
    />
    <CustomersSubnav />
    {feedback}

    {duplicates && duplicates.length > 0 && <div className="catalog-alert" role="alert" style={{ display: 'grid', gap: 8 }}>
      <strong>Potential duplicate customer found:</strong>
      {duplicates.map(d => <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span>{d.name} ({d.reference}) · {d.phone} {d.email && `· ${d.email}`}</span>
        <Link className="catalog-button" href={`/admin/customers/${d.id}`}>Open existing customer</Link>
      </div>)}
      <div>
        <button type="button" className="catalog-button" onClick={() => void submit(true)}>Create separate customer anyway</button>
      </div>
    </div>}

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title="Contact information">
          <div className="catalog-two">
            <Field label="First name"><input required value={firstName} onChange={e => setFirstName(e.target.value)} /></Field>
            <Field label="Last name"><input required value={lastName} onChange={e => setLastName(e.target.value)} /></Field>
            <Field label="Phone number (Tanzania)"><input type="tel" placeholder="0712 345 678" value={phone} onChange={e => setPhone(e.target.value)} /></Field>
            <Field label="Email address (optional)"><input type="email" value={email} onChange={e => setEmail(e.target.value)} /></Field>
          </div>
        </Section>

        {!existing && <Section title="Initial delivery address (optional)">
          <div className="catalog-three">
            <Field label="Region"><input placeholder="e.g. Dar es Salaam" value={region} onChange={e => setRegion(e.target.value)} /></Field>
            <Field label="District"><input placeholder="e.g. Kinondoni" value={district} onChange={e => setDistrict(e.target.value)} /></Field>
            <Field label="Street / Area"><input value={street} onChange={e => setStreet(e.target.value)} /></Field>
          </div>
        </Section>}

        <Section title="Football preferences (explicitly provided only)">
          <div className="catalog-two">
            <Field label="Favourite club"><select value={favouriteClubId} onChange={e => setFavouriteClubId(e.target.value)}>
              <option value="">Not specified</option>{clubs.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select></Field>
            <Field label="Favourite national team"><select value={favouriteNationalTeamId} onChange={e => setFavouriteNationalTeamId(e.target.value)}>
              <option value="">Not specified</option>{nationals.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select></Field>
            <Field label="Preferred jersey size"><select value={preferredSize} onChange={e => setPreferredSize(e.target.value)}>
              <option value="">Not specified</option>{sizes.map(s => <option key={s} value={s}>{s}</option>)}
            </select></Field>
            <Field label="Preferred apparel brand"><select value={preferredBrandId} onChange={e => setPreferredBrandId(e.target.value)}>
              <option value="">Not specified</option>{catalogue.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select></Field>
          </div>
        </Section>
      </div>

      <aside className="catalog-form-side">
        <Section title="Account & consent">
          <Field label="Customer type"><select value={type} onChange={e => setType(e.target.value as CustomerType)}>
            {customerTypes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          <Field label="Account status"><select value={status} onChange={e => setStatus(e.target.value as CustomerStatus)}>
            {customerStatuses.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          <Field label="Preferred language"><select value={preferredLanguage} onChange={e => setPreferredLanguage(e.target.value as 'en' | 'sw')}>
            <option value="en">English</option><option value="sw">Kiswahili</option>
          </select></Field>
          <Field label="Tags (comma-separated)"><input value={tags} placeholder="e.g. Returning customer, Collector" onChange={e => setTags(e.target.value)} /></Field>
          <Check label="Marketing email consent (opt-in)" checked={marketingEmail} onChange={setMarketingEmail} />
          <Check label="Marketing SMS consent (opt-in)" checked={marketingSms} onChange={setMarketingSms} />
          {!existing && <Field label="Internal note (staff only)"><textarea rows={3} value={initialNote} onChange={e => setInitialNote(e.target.value)} /></Field>}
        </Section>
      </aside>
    </div>
  </div>;
}

export function CustomerDetailView({ customerId, initialCustomers, initialOrders, catalogue }: {
  customerId: string;
  initialCustomers: CustomersState;
  initialOrders: OrdersState;
  catalogue: Catalogue;
}) {
  const { state, pending, feedback, mutate } = useCustomersMutation(initialCustomers);
  const customer = state.customers.find(c => c.id === customerId)!;
  const orders = customerOrdersFor(customer, initialOrders.orders);
  const orderIds = new Set(orders.map(o => o.id));
  const returns = initialOrders.returns.filter(r => orderIds.has(r.orderId));
  const tickets = state.tickets.filter(t => t.customerId === customer.id);
  const stats = computeCustomerStats(customer, initialOrders.orders, initialOrders.returns);

  const [noteText, setNoteText] = useState('');
  const [newTag, setNewTag] = useState('');
  const [addrOpen, setAddrOpen] = useState(false);
  const [addrForm, setAddrForm] = useState<Omit<SavedAddress, 'id' | 'isDefault'> & { id?: string; isDefault?: boolean }>({
    label: 'Home', recipient: customerDisplayName(customer), phone: customer.phone,
    region: '', district: '', ward: '', street: '', building: '', landmark: '', instructions: '', isDefault: false,
  });

  const clubName = catalogue.teams.find(t => t.id === customer.preferences.favouriteClubId)?.name;
  const natName = catalogue.teams.find(t => t.id === customer.preferences.favouriteNationalTeamId)?.name;
  const brandName = catalogue.brands.find(b => b.id === customer.preferences.preferredBrandId)?.name;

  return <div className="inv-stack crm-workspace">
    <PageHeading
      title={customerDisplayName(customer)}
      description={`${customer.reference} · ${customer.type === 'registered' ? 'Registered account' : 'Guest contact'} · Customer since ${formatDateTime.format(new Date(customer.createdAt))}`}
      back={{ href: '/admin/customers', label: 'Customers' }}
      actions={<>
        <CustomerStatusBadge status={customer.status} />
        <Link className="catalog-button" href={`/admin/support/new?customer=${customer.id}`}>Create ticket</Link>
        <Link className="catalog-button" href={`/admin/customers/${customer.id}/edit`}>Edit customer</Link>
        <Link className="catalog-button catalog-primary" href={`/admin/orders/new?customer=${customer.id}`}><Plus size={15} />Create order</Link>
      </>}
    />
    <CustomersSubnav />
    {feedback}

    <dl className="inv-summary" aria-label="Customer statistics">
      <div className="inv-stat"><dt>Total orders</dt><dd>{stats.totalOrders}</dd><small>{stats.completedOrders} completed</small></div>
      <div className="inv-stat"><dt>Net spending</dt><dd>{formatPrice(stats.totalNetSpent)}</dd><small>Paid orders net of refunds</small></div>
      <div className="inv-stat"><dt>Average order value</dt><dd>{formatPrice(stats.averageOrderValue)}</dd></div>
      <div className="inv-stat"><dt>Returned orders</dt><dd>{stats.returnedOrders}</dd></div>
      <div className="inv-stat"><dt>Support tickets</dt><dd>{tickets.length}</dd></div>
    </dl>

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title="Order history" description="Derived from shared order records. Updating saved addresses never mutates order snapshots.">
          {orders.length ? <div className="admin-table-scroll">
            <table className="admin-table catalog-table" style={{ minWidth: 560 }}>
              <thead><tr><th>Order</th><th>Date</th><th className="inv-num">Items</th><th className="inv-num">Total</th><th>Payment</th><th>Fulfillment</th></tr></thead>
              <tbody>
                {orders.map(o => <tr key={o.id}>
                  <th scope="row"><Link className="catalog-link" href={`/admin/orders/${o.id}`}>#{o.reference}</Link></th>
                  <td>{formatDateTime.format(new Date(o.createdAt))}</td>
                  <td className="inv-num">{o.items.reduce((s, i) => s + i.quantity, 0)}</td>
                  <td className="inv-num"><strong>{formatPrice(o.total)}</strong></td>
                  <td><PaymentStatusBadge status={o.paymentStatus} /></td>
                  <td><FulfillmentStatusBadge status={o.fulfillmentStatus} /></td>
                </tr>)}
              </tbody>
            </table>
          </div> : <p className="catalog-muted">No orders recorded for this customer yet.</p>}
        </Section>

        <Section title="Support & returns history">
          {tickets.length > 0 && <div style={{ display: 'grid', gap: 6 }}>
            <strong style={{ fontSize: 12 }}>Support tickets</strong>
            {tickets.map(t => <div key={t.id} className="catalog-picker-row">
              <span><Link className="catalog-link" href={`/admin/support/${t.id}`}><code>{t.reference}</code> · {t.subject}</Link></span>
              <TicketStatusBadge status={t.status} />
            </div>)}
          </div>}
          {returns.length > 0 && <div style={{ display: 'grid', gap: 6 }}>
            <strong style={{ fontSize: 12 }}>Returns</strong>
            {returns.map(r => <div key={r.id} className="catalog-picker-row">
              <span><Link className="catalog-link" href={`/admin/orders/returns/${r.id}`}><code>{r.reference}</code> · Order #{r.orderReference}</Link></span>
              <span className="catalog-muted">{r.status}</span>
            </div>)}
          </div>}
          {!tickets.length && !returns.length && <p className="catalog-muted">No support tickets or return requests.</p>}
        </Section>

        <Section title="Activity timeline">
          <ul className="ord-timeline">
            {customer.activity.map(ev => <li key={ev.id}>
              <span className="ord-dot" aria-hidden="true" />
              <div><strong>{ev.title}</strong><p>{ev.detail}</p><small>{formatDateTime.format(new Date(ev.at))}</small></div>
            </li>)}
          </ul>
        </Section>
      </div>

      <aside className="catalog-form-side">
        <Section title="Contact & preferences">
          <dl className="inv-dl" style={{ gridTemplateColumns: '1fr' }}>
            <div><dt>Phone</dt><dd>{customer.phone || '—'}</dd></div>
            <div><dt>Email</dt><dd>{customer.email || '—'}</dd></div>
            <div><dt>Language</dt><dd>{customer.preferences.preferredLanguage === 'sw' ? 'Kiswahili' : 'English'}</dd></div>
            {clubName && <div><dt>Favourite club</dt><dd>{clubName}</dd></div>}
            {natName && <div><dt>Favourite national team</dt><dd>{natName}</dd></div>}
            {customer.preferences.preferredSize && <div><dt>Preferred size</dt><dd>{customer.preferences.preferredSize}</dd></div>}
            {brandName && <div><dt>Preferred brand</dt><dd>{brandName}</dd></div>}
          </dl>
        </Section>

        <Section title="Saved addresses">
          {customer.addresses.map(a => <div key={a.id} className="ord-note" style={{ display: 'grid', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{a.label}{a.isDefault ? ' (Default)' : ''}</strong>
              <button type="button" className="admin-icon" aria-label={`Delete ${a.label}`} onClick={() => void mutate('address-delete', { customerId: customer.id, addressId: a.id }, 'Address removed.')}><Trash2 size={14} /></button>
            </div>
            <span>{[a.street, a.ward, a.district, a.region].filter(Boolean).join(', ')}</span>
            {!a.isDefault && <button type="button" className="catalog-link" style={{ textAlign: 'left', fontSize: 11 }} onClick={() => void mutate('address-default', { customerId: customer.id, addressId: a.id }, 'Default address updated.')}>Set as default</button>}
          </div>)}
          <button type="button" className="catalog-button" onClick={() => setAddrOpen(true)}><Plus size={14} />Add address</button>
        </Section>

        <Section title="Tags">
          <div className="catalog-chips" style={{ padding: 0 }}>
            {customer.tags.map(tag => <button key={tag} type="button" onClick={() => void mutate('customer-tags', { customerIds: [customer.id], mode: 'remove', tags: [tag] }, 'Tag removed.')}>{tag} ×</button>)}
          </div>
          <div className="catalog-media-picker">
            <input value={newTag} placeholder="Add tag…" style={{ padding: '6px 8px', border: '1px solid #d4d4d8', borderRadius: 5, flex: 1 }} onChange={e => setNewTag(e.target.value)} />
            <button type="button" className="catalog-button" disabled={!newTag.trim() || pending} onClick={async () => {
              const res = await mutate('customer-tags', { customerIds: [customer.id], mode: 'add', tags: [newTag] }, 'Tag added.');
              if (res.ok) setNewTag('');
            }}>Add</button>
          </div>
        </Section>

        <Section title="Internal notes" description="Private to staff; never exposed in customer account pages.">
          <textarea rows={2} value={noteText} placeholder="Add internal note…" style={{ padding: 7, border: '1px solid #d4d4d8', borderRadius: 5, font: 'inherit' }} onChange={e => setNoteText(e.target.value)} />
          <button type="button" className="catalog-button" disabled={!noteText.trim() || pending} onClick={async () => {
            const res = await mutate('customer-note', { customerId: customer.id, text: noteText }, 'Internal note added.');
            if (res.ok) setNoteText('');
          }}>Add note</button>
          {customer.notes.map(n => <div key={n.id} className="ord-note">{n.text}<small>{n.author} · {formatDateTime.format(new Date(n.at))}</small></div>)}
        </Section>
      </aside>
    </div>

    {addrOpen && <Drawer title="Add delivery address" onClose={() => setAddrOpen(false)} footer={<>
      <button type="button" className="catalog-button" onClick={() => setAddrOpen(false)}>Cancel</button>
      <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={async () => {
        const res = await mutate('address-save', { customerId: customer.id, address: addrForm }, 'Address saved.');
        if (res.ok) setAddrOpen(false);
      }}>Save address</button>
    </>}>
      <Field label="Label"><input value={addrForm.label} onChange={e => setAddrForm(a => ({ ...a, label: e.target.value }))} /></Field>
      <Field label="Recipient"><input value={addrForm.recipient} onChange={e => setAddrForm(a => ({ ...a, recipient: e.target.value }))} /></Field>
      <Field label="Phone"><input value={addrForm.phone} onChange={e => setAddrForm(a => ({ ...a, phone: e.target.value }))} /></Field>
      <Field label="Region"><input required value={addrForm.region} onChange={e => setAddrForm(a => ({ ...a, region: e.target.value }))} /></Field>
      <Field label="District"><input value={addrForm.district} onChange={e => setAddrForm(a => ({ ...a, district: e.target.value }))} /></Field>
      <Field label="Ward / Shehia"><input value={addrForm.ward} onChange={e => setAddrForm(a => ({ ...a, ward: e.target.value }))} /></Field>
      <Field label="Street / Area"><input required value={addrForm.street} onChange={e => setAddrForm(a => ({ ...a, street: e.target.value }))} /></Field>
      <Field label="Building"><input value={addrForm.building} onChange={e => setAddrForm(a => ({ ...a, building: e.target.value }))} /></Field>
      <Field label="Landmark"><input value={addrForm.landmark} onChange={e => setAddrForm(a => ({ ...a, landmark: e.target.value }))} /></Field>
      <Check label="Set as default address" checked={!!addrForm.isDefault} onChange={isDefault => setAddrForm(a => ({ ...a, isDefault }))} />
    </Drawer>}
  </div>;
}
