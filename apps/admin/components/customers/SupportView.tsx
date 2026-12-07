'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus, Search, Trash2 } from 'lucide-react';
import type { OrdersState } from '../../lib/orders/model';
import {
  customerDisplayName,
  customerOrdersFor,
  renderSupportTemplate,
  ticketCategories,
  ticketPriorities,
  ticketSources,
  ticketStatuses,
  type CustomersState,
  type TicketCategory,
  type TicketPriority,
  type TicketSource,
  type TicketStatus,
} from '../../lib/customers/model';
import { Field, PageHeading, Section } from '../catalogue/Controls';
import { Drawer } from '../inventory/InventoryShell';
import {
  CustomersSubnav,
  TicketPriorityBadge,
  TicketStatusBadge,
  useCustomersMutation,
} from './CustomersShell';

const catMap = new Map<string, string>(ticketCategories);
const formatDateTime = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' });

export function SupportInbox({ initialCustomers }: { initialCustomers: CustomersState }) {
  const { state, pending, feedback, mutate } = useCustomersMutation(initialCustomers);
  const [inbox, setInbox] = useState<'all' | 'open' | 'awaiting-customer' | 'in-progress' | 'resolved' | 'unassigned'>('all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialCustomers.tickets[0]?.id ?? '');
  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCat, setTplCat] = useState<TicketCategory>('order-inquiry');
  const [tplBody, setTplBody] = useState('');

  const openCount = state.tickets.filter(t => ['open', 'in-progress', 'awaiting-customer'].includes(t.status)).length;
  const filtered = state.tickets.filter(t => {
    if (inbox === 'open' && t.status !== 'open') return false;
    if (inbox === 'in-progress' && t.status !== 'in-progress') return false;
    if (inbox === 'awaiting-customer' && t.status !== 'awaiting-customer') return false;
    if (inbox === 'resolved' && t.status !== 'resolved' && t.status !== 'closed') return false;
    if (inbox === 'unassigned' && t.assignedTo) return false;
    if (category && t.category !== category) return false;
    if (query.trim()) {
      const hay = `${t.reference} ${t.subject} ${t.customerName} ${t.orderReference}`.toLowerCase();
      if (!hay.includes(query.trim().toLowerCase())) return false;
    }
    return true;
  });

  const active = filtered.find(t => t.id === selectedId) ?? filtered[0];

  return <div className="inv-stack crm-workspace">
    <PageHeading
      title="Customer support"
      description="Manage inquiries, order issues, and saved response templates."
      actions={<>
        <button type="button" className="catalog-button" onClick={() => setTplOpen(true)}>Saved responses ({state.templates.length})</button>
        <Link className="catalog-button catalog-primary" href="/admin/support/new"><Plus size={16} />Create ticket</Link>
      </>}
    />
    <CustomersSubnav openTicketsCount={openCount} />
    {feedback}

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-tabs" role="group" aria-label="Support inbox queues">
        {([
          ['all', 'All tickets', state.tickets.length],
          ['open', 'Open', state.tickets.filter(t => t.status === 'open').length],
          ['in-progress', 'In progress', state.tickets.filter(t => t.status === 'in-progress').length],
          ['awaiting-customer', 'Awaiting customer', state.tickets.filter(t => t.status === 'awaiting-customer').length],
          ['resolved', 'Resolved', state.tickets.filter(t => t.status === 'resolved' || t.status === 'closed').length],
          ['unassigned', 'Unassigned', state.tickets.filter(t => !t.assignedTo).length],
        ] as const).map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={inbox === key} onClick={() => setInbox(key)}>
            {label}<span>{count}</span>
          </button>
        ))}
      </div>

      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={query} placeholder="Search ticket ref, subject, customer or order ref" onChange={e => setQuery(e.target.value)} />
        </label>
        <Field label="Category"><select value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">All categories</option>{ticketCategories.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
      </div>

      {filtered.length ? <div className="catalog-editor-grid" style={{ padding: 14 }}>
        <div className="admin-table-scroll">
          <table className="admin-table catalog-table" style={{ minWidth: 520 }}>
            <thead><tr><th>Ticket</th><th>Subject &amp; Customer</th><th>Category</th><th>Status</th><th>Priority</th></tr></thead>
            <tbody>
              {filtered.map(t => <tr key={t.id} data-selected={active?.id === t.id || undefined} onClick={() => setSelectedId(t.id)} style={{ cursor: 'pointer' }}>
                <th scope="row"><Link className="catalog-link" href={`/admin/support/${t.id}`}><code>{t.reference}</code></Link></th>
                <td><strong>{t.subject}</strong><br /><small className="catalog-muted">{t.customerName}{t.orderReference ? ` · #${t.orderReference}` : ''}</small></td>
                <td>{catMap.get(t.category) ?? t.category}</td>
                <td><TicketStatusBadge status={t.status} /></td>
                <td><TicketPriorityBadge priority={t.priority} /></td>
              </tr>)}
            </tbody>
          </table>
        </div>

        {active && <aside className="admin-panel catalog-section" style={{ padding: 14 }}>
          <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: 8 }}>
            <div>
              <h2>{active.subject}</h2>
              <p>{active.reference} · {active.customerName} · {formatDateTime.format(new Date(active.updatedAt))}</p>
            </div>
            <Link className="catalog-button catalog-primary" href={`/admin/support/${active.id}`}>Open thread</Link>
          </header>
          <div style={{ display: 'grid', gap: 8 }}>
            {active.messages.slice(-4).map(m => <div key={m.id} className="ord-note" style={m.kind === 'internal-note' ? { background: '#fff8eb', borderColor: '#f3d9a4' } : undefined}>
              <strong>{m.author}</strong> <small style={{ display: 'inline' }}>· {m.kind === 'internal-note' ? 'Internal note' : m.kind}</small>
              <p style={{ marginTop: 4 }}>{m.body}</p>
            </div>)}
          </div>
        </aside>}
      </div> : <div className="admin-empty catalog-empty">
        <strong>No support tickets</strong>
        <p>Customer support requests and manually logged inquiries will appear here.</p>
        <Link className="catalog-button catalog-primary" href="/admin/support/new">Create ticket</Link>
      </div>}
    </section>

    {tplOpen && <Drawer title="Saved response templates" onClose={() => setTplOpen(false)}>
      <p className="catalog-muted">Use safe placeholders: <code>{'{{firstName}}'}</code>, <code>{'{{orderReference}}'}</code>, <code>{'{{ticketReference}}'}</code>. Staff always review responses before sending.</p>
      <div style={{ display: 'grid', gap: 8 }}>
        <Field label="Template name"><input value={tplName} placeholder="e.g. Sizing help" onChange={e => setTplName(e.target.value)} /></Field>
        <Field label="Category"><select value={tplCat} onChange={e => setTplCat(e.target.value as TicketCategory)}>
          {ticketCategories.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Response body"><textarea rows={3} value={tplBody} onChange={e => setTplBody(e.target.value)} /></Field>
        <button type="button" className="catalog-button catalog-primary" disabled={pending || !tplName.trim() || !tplBody.trim()} onClick={async () => {
          const res = await mutate('template-save', { name: tplName, category: tplCat, body: tplBody }, 'Template saved.');
          if (res.ok) { setTplName(''); setTplBody(''); }
        }}>Save template</button>
      </div>
      <div style={{ display: 'grid', gap: 8 }}>
        {state.templates.map(tpl => <div key={tpl.id} className="ord-note">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{tpl.name}</strong>
            <button type="button" className="admin-icon" onClick={() => void mutate('template-delete', { templateId: tpl.id }, 'Template deleted.')}><Trash2 size={14} /></button>
          </div>
          <p style={{ marginTop: 4 }}>{tpl.body}</p>
        </div>)}
      </div>
    </Drawer>}
  </div>;
}

export function NewSupportTicketForm({ initialCustomers, initialOrders }: {
  initialCustomers: CustomersState;
  initialOrders: OrdersState;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const { state, pending, feedback, mutate } = useCustomersMutation(initialCustomers);
  const [customerId, setCustomerId] = useState(params.get('customer') ?? state.customers[0]?.id ?? '');
  const [orderId, setOrderId] = useState(params.get('order') ?? '');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<TicketCategory>('order-inquiry');
  const [priority, setPriority] = useState<TicketPriority>('normal');
  const [source, setSource] = useState<TicketSource>('whatsapp');
  const [description, setDescription] = useState('');

  const selectedCustomer = state.customers.find(c => c.id === customerId);
  const customerOrders = selectedCustomer ? customerOrdersFor(selectedCustomer, initialOrders.orders) : [];

  async function submit() {
    const order = customerOrders.find(o => o.id === orderId);
    const res = await mutate('ticket-create', {
      customerId,
      orderId: order?.id ?? '',
      orderReference: order?.reference ?? '',
      subject, category, priority, source, description,
    }, 'Support ticket created.');
    if (res.ok && res.meta?.ticketId) router.push(`/admin/support/${res.meta.ticketId}`);
  }

  return <div className="inv-stack crm-workspace">
    <PageHeading
      title="Create support ticket"
      description="Log a customer inquiry from website, WhatsApp, phone, email, Instagram, or walk-in."
      back={{ href: '/admin/support', label: 'Support inbox' }}
      actions={<>
        <Link className="catalog-button" href="/admin/support">Cancel</Link>
        <button type="button" className="catalog-button catalog-primary" disabled={pending || !customerId || !subject.trim() || !description.trim()} onClick={() => void submit()}>
          {pending ? 'Creating…' : 'Create ticket'}
        </button>
      </>}
    />
    <CustomersSubnav />
    {feedback}

    <Section title="Ticket details">
      <div className="catalog-two">
        <Field label="Customer"><select value={customerId} onChange={e => { setCustomerId(e.target.value); setOrderId(''); }}>
          <option value="">Select customer</option>
          {state.customers.map(c => <option key={c.id} value={c.id}>{customerDisplayName(c)} ({c.phone || c.email})</option>)}
        </select></Field>
        <Field label="Related order (optional)"><select value={orderId} onChange={e => setOrderId(e.target.value)}>
          <option value="">None</option>
          {customerOrders.map(o => <option key={o.id} value={o.id}>#{o.reference} · {o.status}</option>)}
        </select></Field>
        <Field label="Category"><select value={category} onChange={e => setCategory(e.target.value as TicketCategory)}>
          {ticketCategories.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Priority"><select value={priority} onChange={e => setPriority(e.target.value as TicketPriority)}>
          {ticketPriorities.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
        <Field label="Origin source"><select value={source} onChange={e => setSource(e.target.value as TicketSource)}>
          {ticketSources.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></Field>
      </div>
      <Field label="Subject"><input required value={subject} maxLength={160} onChange={e => setSubject(e.target.value)} /></Field>
      <Field label="Description"><textarea required rows={4} value={description} maxLength={2000} onChange={e => setDescription(e.target.value)} /></Field>
    </Section>
  </div>;
}

export function SupportTicketDetailView({ ticketId, initialCustomers, initialOrders }: {
  ticketId: string;
  initialCustomers: CustomersState;
  initialOrders: OrdersState;
}) {
  const { state, pending, feedback, mutate } = useCustomersMutation(initialCustomers);
  const ticket = state.tickets.find(t => t.id === ticketId)!;
  const customer = state.customers.find(c => c.id === ticket.customerId);
  const customerOrders = customer ? customerOrdersFor(customer, initialOrders.orders) : [];

  const [replyKind, setReplyKind] = useState<'staff-reply' | 'internal-note'>('staff-reply');
  const [body, setBody] = useState('');
  const [assignee, setAssignee] = useState(ticket.assignedTo);

  async function send() {
    const res = await mutate('ticket-message', { ticketId: ticket.id, kind: replyKind, body },
      replyKind === 'internal-note' ? 'Internal note added.' : 'Reply posted to local development conversation.');
    if (res.ok) setBody('');
  }

  return <div className="inv-stack crm-workspace">
    <PageHeading
      title={`${ticket.reference} · ${ticket.subject}`}
      description={`${ticket.customerName} · ${catMap.get(ticket.category) ?? ticket.category} · Source: ${ticket.source}`}
      back={{ href: '/admin/support', label: 'Support inbox' }}
      actions={<>
        <TicketStatusBadge status={ticket.status} />
        <TicketPriorityBadge priority={ticket.priority} />
        {ticket.status !== 'resolved' && ticket.status !== 'closed'
          ? <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('ticket-update', { ticketId: ticket.id, status: 'resolved' }, 'Ticket resolved.')}>Resolve ticket</button>
          : <button type="button" className="catalog-button" disabled={pending} onClick={() => void mutate('ticket-update', { ticketId: ticket.id, status: 'open' }, 'Ticket reopened.')}>Reopen ticket</button>}
      </>}
    />
    <CustomersSubnav />
    {feedback}

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title="Conversation" description="Local development conversation log (no external email, SMS, or WhatsApp delivery). Internal notes are strictly hidden from customers.">
          <div style={{ display: 'grid', gap: 10 }}>
            {ticket.messages.map(m => <div key={m.id} className="ord-note crm-message" data-kind={m.kind}>
              <div className="crm-message-heading">
                <strong>{m.author} {m.kind === 'internal-note' ? '(Internal note — private)' : m.kind === 'customer' ? '(Customer)' : m.kind === 'system' ? '(System)' : '(Staff reply)'}</strong>
                <small style={{ margin: 0 }}>{formatDateTime.format(new Date(m.at))}</small>
              </div>
              <p style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>{m.body}</p>
            </div>)}
          </div>
        </Section>

        <Section title="Reply composer">
          <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className={`catalog-button ${replyKind === 'staff-reply' ? 'catalog-primary' : ''}`} onClick={() => setReplyKind('staff-reply')} aria-pressed={replyKind === 'staff-reply'}>Customer reply</button>
            <button type="button" className={`catalog-button ${replyKind === 'internal-note' ? 'catalog-primary' : ''}`} onClick={() => setReplyKind('internal-note')} aria-pressed={replyKind === 'internal-note'}>Internal note (private)</button>
            <select aria-label="Insert saved response" style={{ padding: '6px 8px', border: '1px solid #d4d4d8', borderRadius: 5 }} value="" onChange={e => {
              const tpl = state.templates.find(t => t.id === e.target.value);
              if (tpl) setBody(renderSupportTemplate(tpl.body, { firstName: customer?.firstName, orderReference: ticket.orderReference, ticketReference: ticket.reference }));
            }}>
              <option value="">Insert saved response…</option>
              {state.templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <textarea className="crm-reply-input" aria-label={replyKind === 'internal-note' ? 'Private staff note' : 'Customer reply'} rows={4} value={body} placeholder={replyKind === 'internal-note' ? 'Write a private staff note…' : 'Write a customer-visible reply (review before sending)…'} style={{ padding: 8, border: '1px solid #d4d4d8', borderRadius: 5, font: 'inherit' }} onChange={e => setBody(e.target.value)} />
          <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="catalog-button catalog-primary" disabled={pending || !body.trim()} onClick={() => void send()}>
              {replyKind === 'internal-note' ? 'Add internal note' : 'Send reply'}
            </button>
          </div>
        </Section>
      </div>

      <aside className="catalog-form-side">
        <Section title="Ticket controls">
          <Field label="Status"><select value={ticket.status} onChange={e => void mutate('ticket-update', { ticketId: ticket.id, status: e.target.value as TicketStatus }, 'Ticket status updated.')}>
            {ticketStatuses.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          <Field label="Priority"><select value={ticket.priority} onChange={e => void mutate('ticket-update', { ticketId: ticket.id, priority: e.target.value as TicketPriority }, 'Priority updated.')}>
            {ticketPriorities.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          <Field label="Assigned staff"><input value={assignee} placeholder="Unassigned" onChange={e => setAssignee(e.target.value)} /></Field>
          <button type="button" className="catalog-button" disabled={pending} onClick={() => void mutate('ticket-update', { ticketId: ticket.id, assignedTo: assignee }, 'Assignment saved.')}>Save assignment</button>
        </Section>

        <Section title="Customer context">
          {customer ? <>
            <Link className="catalog-link" href={`/admin/customers/${customer.id}`}>{customerDisplayName(customer)}</Link>
            <p className="catalog-muted">{customer.phone || customer.email}</p>
            {ticket.orderId && <Link className="catalog-link" href={`/admin/orders/${ticket.orderId}`}>Related order #{ticket.orderReference}</Link>}
            {customerOrders.length > 0 && <div style={{ display: 'grid', gap: 4 }}>
              <strong style={{ fontSize: 12 }}>Recent orders</strong>
              {customerOrders.slice(0, 4).map(o => <Link key={o.id} className="catalog-link" style={{ fontSize: 12 }} href={`/admin/orders/${o.id}`}>#{o.reference} · {o.fulfillmentStatus}</Link>)}
            </div>}
          </> : <p className="catalog-muted">{ticket.customerName}</p>}
        </Section>
      </aside>
    </div>
  </div>;
}
