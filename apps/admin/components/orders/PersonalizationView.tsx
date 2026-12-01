'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Printer, Search } from 'lucide-react';
import { formatPrice } from '../../lib/commerce';
import type { Catalogue } from '../../lib/catalogue/model';
import type { InventoryState } from '../../lib/inventory/model';
import {
  personalizationStatuses,
  summarizePersonalization,
  type OrdersState,
  type QualityChecklist,
} from '../../lib/orders/model';
import { Amount, Check, ConfirmDialog, Field, PageHeading, Section, Thumbnail } from '../catalogue/Controls';
import { OrdersSubnav, PersonalizationStatusBadge, useOrdersMutation } from './OrdersShell';

const formatDate = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeZone: 'Africa/Dar_es_Salaam' });

export function PersonalizationQueue({ initialOrders, initialInventory, initialCatalogue, assets }: {
  initialOrders: OrdersState;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
  assets: string[];
}) {
  const { orders, inventory, pending, feedback, mutate } = useOrdersMutation(initialOrders, initialInventory, initialCatalogue);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [locationId, setLocationId] = useState('');

  const summary = summarizePersonalization(orders.jobs);
  const filtered = orders.jobs.filter(job => {
    if (status && job.status !== status) return false;
    if (locationId && job.locationId !== locationId) return false;
    if (query.trim()) {
      const hay = `${job.reference} ${job.orderReference} ${job.productName} ${job.sku} ${job.customName} ${job.customNumber} ${job.teamName}`.toLowerCase();
      if (!hay.includes(query.trim().toLowerCase())) return false;
    }
    return true;
  });

  return <div className="inv-stack">
    <PageHeading
      title="Personalization"
      description="Manage custom jersey printing, production, and quality checks."
    />
    <OrdersSubnav draftsCount={orders.drafts.length} pendingJobsCount={summary.pending + summary.inProgress + summary.qualityCheck + summary.reworkRequired} />
    {feedback}

    <dl className="inv-summary" aria-label="Personalization summary">
      <div className="inv-stat"><dt>Pending jobs</dt><dd>{summary.pending}</dd></div>
      <div className="inv-stat"><dt>In progress</dt><dd>{summary.inProgress}</dd></div>
      <div className="inv-stat"><dt>Awaiting QC</dt><dd>{summary.qualityCheck}</dd></div>
      <div className="inv-stat"><dt>Completed today</dt><dd>{summary.completedToday}</dd></div>
      <div className="inv-stat"><dt>Rework required</dt><dd>{summary.reworkRequired}</dd></div>
    </dl>

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={query} placeholder="Search job, order, product, custom name or number" onChange={e => setQuery(e.target.value)} />
        </label>
        <div className="catalog-actions">
          <Field label="Status"><select value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">All</option>{personalizationStatuses.filter(([k]) => k !== 'not-required').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          <Field label="Location"><select value={locationId} onChange={e => setLocationId(e.target.value)}>
            <option value="">All locations</option>{inventory.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select></Field>
        </div>
      </div>

      {filtered.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Job</th><th>Order</th><th>Product</th><th>Size</th><th>Custom name</th><th>Number</th>
            <th className="inv-num">Qty</th><th>Status</th><th>Created</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {filtered.map(job => <tr key={job.id}>
              <th scope="row"><Link className="catalog-link" href={`/admin/personalization/${job.id}`}><code>{job.reference}</code></Link></th>
              <td><Link href={`/admin/orders/${job.orderId}`}>#{job.orderReference}</Link></td>
              <td><div className="catalog-row-name"><Thumbnail media={job.image ? { key: job.image, alt: job.productName } : undefined} assets={assets} /><strong>{job.productName}</strong></div></td>
              <td>{job.size}</td>
              <td><strong>{job.customName || '—'}</strong></td>
              <td><strong>{job.customNumber || '—'}</strong></td>
              <td className="inv-num">{job.quantity}</td>
              <td><PersonalizationStatusBadge status={job.status} /></td>
              <td>{formatDate.format(new Date(job.createdAt))}</td>
              <td>
                <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
                  {(job.status === 'pending' || job.status === 'rework-required') && <button type="button" className="catalog-button catalog-primary" disabled={pending}
                    onClick={() => void mutate('job-update', { jobId: job.id, nextStatus: 'in-progress' }, `Started printing ${job.reference}.`)}>Start</button>}
                  {job.status === 'in-progress' && <button type="button" className="catalog-button catalog-primary" disabled={pending}
                    onClick={() => void mutate('job-update', { jobId: job.id, nextStatus: 'quality-check' }, `Submitted ${job.reference} for QC.`)}>Submit QC</button>}
                  <Link className="catalog-button" href={`/admin/personalization/${job.id}`}>Open</Link>
                </div>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No personalization jobs</strong>
        <p>Printing jobs are created automatically when orders with personalized jerseys are paid or started for processing.</p>
      </div>}
    </section>
  </div>;
}

export function PersonalizationDetailView({ jobId, initialOrders, initialInventory, initialCatalogue }: {
  jobId: string;
  initialOrders: OrdersState;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
}) {
  const { orders, pending, feedback, mutate } = useOrdersMutation(initialOrders, initialInventory, initialCatalogue);
  const job = orders.jobs.find(j => j.id === jobId)!;

  const [checklist, setChecklist] = useState<QualityChecklist>(job.checklist);
  const [printingMethod, setPrintingMethod] = useState(job.printingMethod);
  const [notes, setNotes] = useState(job.notes);
  const [reworkOpen, setReworkOpen] = useState(false);
  const [reworkReason, setReworkReason] = useState('');
  const [damageOpen, setDamageOpen] = useState(false);
  const [damageQty, setDamageQty] = useState<number | null>(1);
  const [damageNote, setDamageNote] = useState('');

  const allChecked = Object.values(checklist).every(Boolean);

  return <div className="inv-stack">
    <div className="no-print">
      <PageHeading
        title={`Printing job ${job.reference}`}
        description={`Order #${job.orderReference} · ${job.productName} · Size ${job.size} · Qty ${job.quantity}`}
        back={{ href: '/admin/personalization', label: 'Personalization queue' }}
        actions={<>
          <PersonalizationStatusBadge status={job.status} />
          <Link className="catalog-button" href={`/admin/orders/${job.orderId}`}>View order</Link>
          <button type="button" className="catalog-button" onClick={() => window.print()}><Printer size={15} />Print job sheet</button>
          {(job.status === 'pending' || job.status === 'rework-required') && <button type="button" className="catalog-button catalog-primary" disabled={pending}
            onClick={() => void mutate('job-update', { jobId: job.id, nextStatus: 'in-progress', printingMethod, notes }, 'Printing started.')}>Start printing</button>}
          {job.status === 'in-progress' && <button type="button" className="catalog-button catalog-primary" disabled={pending}
            onClick={() => void mutate('job-update', { jobId: job.id, nextStatus: 'quality-check', printingMethod, notes, checklist }, 'Submitted for quality control.')}>Submit for QC</button>}
          {job.status === 'quality-check' && <button type="button" className="catalog-button catalog-primary" disabled={pending || !allChecked}
            onClick={() => void mutate('job-update', { jobId: job.id, nextStatus: 'completed', printingMethod, notes, checklist }, 'Quality control approved!')}>Approve QC</button>}
        </>}
      />
    </div>
    <OrdersSubnav draftsCount={orders.drafts.length} />
    {feedback}

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title="Personalization preview" description="Neutral typography preview for spelling and number verification (illustrative layout only).">
          <div className="ord-print-preview">
            <div className="ord-jersey-back">
              <span className="ord-jersey-name">{job.customName || 'NO NAME'}</span>
              <span className="ord-jersey-number">{job.customNumber || '—'}</span>
            </div>
          </div>
          <dl className="inv-dl">
            <div><dt>Product</dt><dd>{job.productName}</dd></div>
            <div><dt>Team / Season / Edition</dt><dd>{[job.teamName, job.season, job.edition].filter(Boolean).join(' · ')}</dd></div>
            <div><dt>Size / SKU</dt><dd>{job.size} · <code>{job.sku}</code></dd></div>
            <div><dt>Quantity / Fee</dt><dd>{job.quantity} × {formatPrice(job.fee)}</dd></div>
            <div><dt>Custom name</dt><dd><strong>{job.customName || '—'}</strong></dd></div>
            <div><dt>Custom number</dt><dd><strong>{job.customNumber || '—'}</strong></dd></div>
          </dl>
          {job.instructions && <p className="catalog-muted"><strong>Instructions:</strong> {job.instructions}</p>}
        </Section>

        <Section title="Quality control checklist" description="Every check must pass before approving this printing job.">
          <div className="ord-checklist">
            <Check label="Correct jersey & edition" checked={checklist.correctJersey} onChange={v => setChecklist(c => ({ ...c, correctJersey: v }))} />
            <Check label="Correct size" checked={checklist.correctSize} onChange={v => setChecklist(c => ({ ...c, correctSize: v }))} />
            <Check label="Correct spelling" checked={checklist.correctSpelling} onChange={v => setChecklist(c => ({ ...c, correctSpelling: v }))} />
            <Check label="Correct number" checked={checklist.correctNumber} onChange={v => setChecklist(c => ({ ...c, correctNumber: v }))} />
            <Check label="Correct placement & alignment" checked={checklist.correctPlacement} onChange={v => setChecklist(c => ({ ...c, correctPlacement: v }))} />
            <Check label="Print quality acceptable" checked={checklist.printQualityOk} onChange={v => setChecklist(c => ({ ...c, printQualityOk: v }))} />
            <Check label="Jersey condition acceptable" checked={checklist.jerseyConditionOk} onChange={v => setChecklist(c => ({ ...c, jerseyConditionOk: v }))} />
          </div>
          <div className="catalog-actions no-print" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="catalog-button" disabled={pending} onClick={() => void mutate('job-update', { jobId: job.id, printingMethod, notes, checklist }, 'Saved QC checklist.')}>Save progress</button>
            {(job.status === 'in-progress' || job.status === 'quality-check') && <button type="button" className="catalog-button catalog-text-danger" onClick={() => setReworkOpen(true)}>Request rework</button>}
            {job.status !== 'completed' && job.status !== 'cancelled' && <button type="button" className="catalog-button catalog-text-danger" onClick={() => setDamageOpen(true)}><AlertTriangle size={14} />Record printing damage</button>}
          </div>
        </Section>
      </div>

      <aside className="catalog-form-side">
        <Section title="Production details">
          <Field label="Printing method (optional)"><input value={printingMethod} placeholder="e.g. Heat-press vinyl" onChange={e => setPrintingMethod(e.target.value)} /></Field>
          <Field label="Internal production notes"><textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
          {job.reworkReason && <div className="catalog-alert"><strong>Rework reason:</strong> {job.reworkReason}</div>}
          {job.damageIncidents.length > 0 && <div style={{ display: 'grid', gap: 6 }}>
            <strong style={{ fontSize: 12 }}>Damage incidents</strong>
            {job.damageIncidents.map(inc => <div key={inc.id} className="ord-note">{inc.quantity} unit(s) damaged: {inc.note}</div>)}
          </div>}
        </Section>
      </aside>
    </div>

    {reworkOpen && <ConfirmDialog
      title={`Request rework for ${job.reference}`}
      action="Request rework"
      danger
      cancel={() => setReworkOpen(false)}
      confirm={async () => {
        const res = await mutate('job-update', { jobId: job.id, nextStatus: 'rework-required', reworkReason }, 'Rework requested.');
        if (res.ok) setReworkOpen(false);
      }}
      pending={pending}
    >
      <Field label="Rework reason"><textarea required rows={3} value={reworkReason} placeholder="Describe the print defect or alignment issue" onChange={e => setReworkReason(e.target.value)} /></Field>
    </ConfirmDialog>}

    {damageOpen && <ConfirmDialog
      title={`Record printing damage · ${job.reference}`}
      action="Mark damaged in inventory"
      danger
      cancel={() => setDamageOpen(false)}
      confirm={async () => {
        const res = await mutate('job-damage', { jobId: job.id, quantity: damageQty ?? 1, note: damageNote }, 'Printing damage recorded and stock marked unavailable.');
        if (res.ok) setDamageOpen(false);
      }}
      pending={pending}
    >
      <p>This records an explicit <code>damaged</code> inventory movement and moves the job to rework required without overwriting job history.</p>
      <Amount label="Damaged units" value={damageQty} onChange={setDamageQty} />
      <Field label="Incident details"><textarea rows={2} value={damageNote} onChange={e => setDamageNote(e.target.value)} /></Field>
    </ConfirmDialog>}
  </div>;
}
