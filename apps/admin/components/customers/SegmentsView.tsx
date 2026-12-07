'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { formatPrice } from '../../lib/commerce';
import type { Catalogue } from '../../lib/catalogue/model';
import type { OrdersState } from '../../lib/orders/model';
import {
  computeCustomerStats,
  customerDisplayName,
  evaluateSegment,
  segmentConditionFields,
  type CustomerSegment,
  type CustomersState,
  type SegmentCondition,
  type SegmentConditionField,
  type SegmentOperator,
} from '../../lib/customers/model';
import { ConfirmDialog, Field, PageHeading, Section } from '../catalogue/Controls';
import { Drawer } from '../inventory/InventoryShell';
import { CustomersSubnav, CustomerStatusBadge, useCustomersMutation } from './CustomersShell';

const formatDate = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeZone: 'Africa/Dar_es_Salaam' });

export function SegmentsListing({ initialCustomers, initialOrders, catalogue }: {
  initialCustomers: CustomersState;
  initialOrders: OrdersState;
  catalogue: Catalogue;
}) {
  const { state, pending, feedback, mutate } = useCustomersMutation(initialCustomers);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editId, setEditId] = useState<string>();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [match, setMatch] = useState<'all' | 'any'>('all');
  const [conditions, setConditions] = useState<SegmentCondition[]>([{ field: 'orderCount', operator: 'at-least', value: '1' }]);
  const [deleteTarget, setDeleteTarget] = useState<CustomerSegment>();

  const draftSegment: CustomerSegment = {
    id: editId ?? 'preview',
    name: name || 'Preview',
    description,
    kind: 'custom',
    match,
    conditions,
    updatedAt: new Date().toISOString(),
  };
  const liveMatches = evaluateSegment(draftSegment, state, initialOrders.orders, initialOrders.returns, catalogue);

  function openCreate() {
    setEditId(undefined);
    setName('');
    setDescription('');
    setMatch('all');
    setConditions([{ field: 'orderCount', operator: 'at-least', value: '1' }]);
    setBuilderOpen(true);
  }

  function openEdit(seg: CustomerSegment, duplicate = false) {
    setEditId(duplicate || seg.kind === 'default' ? undefined : seg.id);
    setName(duplicate ? `${seg.name} (copy)` : seg.name);
    setDescription(seg.description);
    setMatch(seg.match);
    setConditions(seg.conditions.length ? structuredClone(seg.conditions) : [{ field: 'orderCount', operator: 'at-least', value: '1' }]);
    setBuilderOpen(true);
  }

  return <div className="inv-stack crm-workspace">
    <PageHeading
      title="Customer segments"
      description="Group customers dynamically by purchase behaviour, location, tags, and support activity."
      actions={<button type="button" className="catalog-button catalog-primary" onClick={openCreate}><Plus size={16} />Create segment</button>}
    />
    <CustomersSubnav />
    {feedback}

    <section className="admin-panel catalog-table-panel">
      <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Segment</th><th>Description</th><th className="inv-num">Matching customers</th><th>Type</th><th>Updated</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {state.segments.map(seg => {
              const matches = evaluateSegment(seg, state, initialOrders.orders, initialOrders.returns, catalogue);
              return <tr key={seg.id}>
                <th scope="row"><Link className="catalog-link" href={`/admin/customers/segments/${seg.id}`}>{seg.name}</Link></th>
                <td className="catalog-muted">{seg.description || '—'}</td>
                <td className="inv-num"><strong>{matches.length}</strong></td>
                <td>{seg.kind === 'default' ? 'Default' : 'Custom'}</td>
                <td>{formatDate.format(new Date(seg.updatedAt))}</td>
                <td>
                  <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
                    <Link className="catalog-button" href={`/admin/customers/segments/${seg.id}`}>View</Link>
                    {seg.kind === 'custom' && <button type="button" className="catalog-button" onClick={() => openEdit(seg)}>Edit</button>}
                    <button type="button" className="catalog-button" onClick={() => openEdit(seg, true)}>Duplicate</button>
                    {seg.kind === 'custom' && <button type="button" className="catalog-button catalog-text-danger" onClick={() => setDeleteTarget(seg)}>Delete</button>}
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </section>

    {builderOpen && <Drawer
      title={editId ? 'Edit custom segment' : 'Create custom segment'}
      onClose={() => setBuilderOpen(false)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => setBuilderOpen(false)}>Cancel</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending || !name.trim()} onClick={async () => {
          const res = await mutate('segment-save', { id: editId, name, description, match, conditions }, editId ? 'Segment updated.' : 'Custom segment created.');
          if (res.ok) setBuilderOpen(false);
        }}>{pending ? 'Saving…' : 'Save segment'}</button>
      </>}
    >
      <Field label="Segment name"><input required value={name} placeholder="e.g. Dar es Salaam repeat buyers" onChange={e => setName(e.target.value)} /></Field>
      <Field label="Description"><textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} /></Field>
      <Field label="Match logic"><select value={match} onChange={e => setMatch(e.target.value as 'all' | 'any')}>
        <option value="all">Match ALL conditions (AND)</option>
        <option value="any">Match ANY condition (OR)</option>
      </select></Field>

      {conditions.map((cond, idx) => <div key={idx} className="ord-note" style={{ display: 'grid', gap: 6 }}>
        <div className="catalog-two">
          <Field label="Field"><select value={cond.field} onChange={e => setConditions(p => p.map((c, i) => i === idx ? { ...c, field: e.target.value as SegmentConditionField } : c))}>
            {segmentConditionFields.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          <Field label="Operator"><select value={cond.operator} onChange={e => setConditions(p => p.map((c, i) => i === idx ? { ...c, operator: e.target.value as SegmentOperator } : c))}>
            <option value="is">Is</option>
            <option value="at-least">At least (≥)</option>
            <option value="at-most">At most (≤)</option>
            <option value="contains">Contains</option>
          </select></Field>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'end' }}>
          <Field label="Value"><input value={cond.value} placeholder="Value" onChange={e => setConditions(p => p.map((c, i) => i === idx ? { ...c, value: e.target.value } : c))} /></Field>
          {conditions.length > 1 && <button type="button" className="admin-icon" onClick={() => setConditions(p => p.filter((_, i) => i !== idx))}><Trash2 size={15} /></button>}
        </div>
      </div>)}

      <button type="button" className="catalog-button" onClick={() => setConditions(p => [...p, { field: 'region', operator: 'contains', value: '' }])}><Plus size={14} />Add condition</button>
      <p className="catalog-feedback">Live preview: <strong>{liveMatches.length}</strong> matching customer{liveMatches.length === 1 ? '' : 's'}.</p>
    </Drawer>}

    {deleteTarget && <ConfirmDialog
      title={`Delete segment "${deleteTarget.name}"?`}
      action="Delete segment"
      danger
      cancel={() => setDeleteTarget(undefined)}
      confirm={async () => {
        const res = await mutate('segment-delete', { segmentId: deleteTarget.id }, 'Segment deleted.');
        if (res.ok) setDeleteTarget(undefined);
      }}
      pending={pending}
    >
      <p>Deleting a segment does not affect customer records.</p>
    </ConfirmDialog>}
  </div>;
}

export function SegmentDetailView({ segmentId, initialCustomers, initialOrders, catalogue }: {
  segmentId: string;
  initialCustomers: CustomersState;
  initialOrders: OrdersState;
  catalogue: Catalogue;
}) {
  const router = useRouter();
  const { state, pending, feedback, mutate } = useCustomersMutation(initialCustomers);
  const segment = state.segments.find(s => s.id === segmentId)!;
  const matches = evaluateSegment(segment, state, initialOrders.orders, initialOrders.returns, catalogue);
  const totalRevenue = matches.reduce((sum, c) => sum + computeCustomerStats(c, initialOrders.orders, initialOrders.returns).totalNetSpent, 0);
  const totalOrders = matches.reduce((sum, c) => sum + computeCustomerStats(c, initialOrders.orders, initialOrders.returns).totalOrders, 0);

  return <div className="inv-stack crm-workspace">
    <PageHeading
      title={segment.name}
      description={segment.description || `${segment.kind} segment · Match ${segment.match.toUpperCase()}`}
      back={{ href: '/admin/customers/segments', label: 'Segments' }}
      actions={segment.kind === 'custom' ? <button type="button" className="catalog-button catalog-text-danger" disabled={pending} onClick={async () => {
        const res = await mutate('segment-delete', { segmentId: segment.id }, 'Segment deleted.');
        if (res.ok) router.push('/admin/customers/segments');
      }}>Delete segment</button> : undefined}
    />
    <CustomersSubnav />
    {feedback}

    <dl className="inv-summary">
      <div className="inv-stat"><dt>Matching customers</dt><dd>{matches.length}</dd></div>
      <div className="inv-stat"><dt>Combined orders</dt><dd>{totalOrders}</dd></div>
      <div className="inv-stat"><dt>Combined net spend</dt><dd>{formatPrice(totalRevenue)}</dd></div>
    </dl>

    <Section title="Segment definition">
      <p className="catalog-muted">Match <strong>{segment.match === 'all' ? 'ALL' : 'ANY'}</strong> of the following conditions:</p>
      <ul style={{ display: 'grid', gap: 4, fontSize: 13 }}>
        {segment.conditions.map((c, i) => <li key={i}><code>{c.field}</code> {c.operator} <strong>{c.value}</strong></li>)}
      </ul>
    </Section>

    <section className="admin-panel catalog-table-panel">
      {matches.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr><th>Customer</th><th>Contact</th><th className="inv-num">Orders</th><th className="inv-num">Net spent</th><th>Status</th></tr></thead>
          <tbody>
            {matches.map(c => {
              const s = computeCustomerStats(c, initialOrders.orders, initialOrders.returns);
              return <tr key={c.id}>
                <th scope="row"><Link className="catalog-link" href={`/admin/customers/${c.id}`}>{customerDisplayName(c)}</Link></th>
                <td>{c.phone || c.email}</td>
                <td className="inv-num">{s.totalOrders}</td>
                <td className="inv-num"><strong>{formatPrice(s.totalNetSpent)}</strong></td>
                <td><CustomerStatusBadge status={c.status} /></td>
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No customers match this segment</strong>
        <p>Matching membership updates automatically as customers place orders or update their profiles.</p>
      </div>}
    </section>
  </div>;
}
