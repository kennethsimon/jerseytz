'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowDownToLine, Plus, Printer } from 'lucide-react';
import { formatPrice } from '../../lib/commerce';
import type { DeliveryState } from '../../lib/delivery/model';
import type { OrdersState } from '../../lib/orders/model';
import {
  refundableBalance,
  refundReasons,
  refundStatuses,
  summarizeRefunds,
  type PaymentSettings,
  type PaymentsState,
  type RefundReason,
  type RefundType,
} from '../../lib/payments/model';
import { exportRefundsCsv } from '../../lib/payments/operations';
import { Amount, Check, ConfirmDialog, Field, PageHeading, Section } from '../catalogue/Controls';
import { downloadText } from '../inventory/InventoryShell';
import { PaymentsSubnav, RefundBadge, usePaymentsMutation } from './PaymentsViews';

const reasonLabel = new Map<string, string>(refundReasons);
const formatDateTime = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' });

export function RefundsListing({ initialPayments, initialOrders }: { initialPayments: PaymentsState; initialOrders: OrdersState }) {
  const { payments } = usePaymentsMutation(initialPayments, initialOrders);
  const [status, setStatus] = useState('');
  const summary = summarizeRefunds(payments);
  const filtered = payments.refunds.filter(r => !status || r.status === status);

  return <div className="inv-stack">
    <PageHeading
      title="Refunds"
      description="Review, approve, and track customer refunds independently of inventory restocking."
      actions={<>
        <button type="button" className="catalog-button" disabled={!filtered.length} onClick={() => downloadText('jerseytz-refunds.csv', exportRefundsCsv(filtered))}>
          <ArrowDownToLine size={15} />Export refunds
        </button>
        <Link className="catalog-button catalog-primary" href="/admin/payments/refunds/new"><Plus size={15} />Create refund request</Link>
      </>}
    />
    <PaymentsSubnav />

    <dl className="inv-summary">
      <div className="inv-stat"><dt>Pending requests</dt><dd>{summary.pending}</dd></div>
      <div className="inv-stat"><dt>Approved</dt><dd>{summary.approved}</dd><small>Funds not yet returned</small></div>
      <div className="inv-stat"><dt>Processing</dt><dd>{summary.processing}</dd></div>
      <div className="inv-stat"><dt>Completed</dt><dd>{summary.completed}</dd></div>
      <div className="inv-stat"><dt>Failed</dt><dd>{summary.failed}</dd></div>
      <div className="inv-stat"><dt>Total refunded</dt><dd>{formatPrice(summary.totalRefunded)}</dd></div>
    </dl>

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-tabs" role="group" aria-label="Refund status tabs">
        <button type="button" aria-pressed={status === ''} onClick={() => setStatus('')}>All<span>{payments.refunds.length}</span></button>
        {refundStatuses.map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)}>
          {l}<span>{payments.refunds.filter(r => r.status === k).length}</span>
        </button>)}
      </div>

      {filtered.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Refund</th><th>Order</th><th>Customer</th><th>Original payment</th><th className="inv-num">Amount</th>
            <th>Reason</th><th>Status</th><th>Requested</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {filtered.map(r => <tr key={r.id}>
              <th scope="row"><Link className="catalog-link" href={`/admin/payments/refunds/${r.id}`}><code>{r.reference}</code></Link></th>
              <td><Link href={`/admin/orders/${r.orderId}`}>#{r.orderReference}</Link></td>
              <td>{r.customerName}</td>
              <td><Link href={`/admin/payments/${r.transactionId}`}><code>{r.transactionReference}</code></Link></td>
              <td className="inv-num"><strong>{formatPrice(r.amount)}</strong></td>
              <td>{reasonLabel.get(r.reason) ?? r.reason}</td>
              <td><RefundBadge status={r.status} /></td>
              <td>{formatDateTime.format(new Date(r.createdAt))}</td>
              <td><Link className="catalog-button" href={`/admin/payments/refunds/${r.id}`}>Open</Link></td>
            </tr>)}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No refunds found</strong>
        <p>Create a refund request against a successful payment transaction.</p>
        <Link className="catalog-button catalog-primary" href="/admin/payments/refunds/new">Create refund request</Link>
      </div>}
    </section>
  </div>;
}

export function NewRefundForm({ initialPayments, initialOrders }: { initialPayments: PaymentsState; initialOrders: OrdersState }) {
  const router = useRouter();
  const params = useSearchParams();
  const { payments, pending, feedback, mutate } = usePaymentsMutation(initialPayments, initialOrders);
  const eligibleTxs = payments.transactions.filter(t => t.status === 'successful' && refundableBalance(t, payments.refunds).remaining > 0);
  const [txId, setTxId] = useState(params.get('tx') ?? eligibleTxs[0]?.id ?? '');
  const selectedTx = eligibleTxs.find(t => t.id === txId);
  const bal = selectedTx ? refundableBalance(selectedTx, payments.refunds) : { completed: 0, pending: 0, remaining: 0 };

  const [type, setType] = useState<RefundType>('full');
  const [amount, setAmount] = useState<number | null>(bal.remaining);
  const [reason, setReason] = useState<RefundReason>('order-cancelled');
  const [notes, setNotes] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  return <div className="inv-stack">
    <PageHeading
      title="Create refund request"
      description="Refunds are validated against remaining refundable balances and do not automatically restock inventory."
      back={{ href: '/admin/payments/refunds', label: 'Refunds' }}
      actions={<>
        <Link className="catalog-button" href="/admin/payments/refunds">Cancel</Link>
        <button type="button" className="catalog-button catalog-primary" disabled={pending || !selectedTx || !amount} onClick={() => setConfirmOpen(true)}>Review &amp; submit</button>
      </>}
    />
    <PaymentsSubnav />
    {feedback}

    {eligibleTxs.length ? <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title="Refund details">
          <Field label="Eligible payment transaction"><select value={txId} onChange={e => {
            setTxId(e.target.value);
            const next = eligibleTxs.find(t => t.id === e.target.value);
            if (next) setAmount(refundableBalance(next, payments.refunds).remaining);
          }}>
            {eligibleTxs.map(t => <option key={t.id} value={t.id}>{t.reference} · #{t.orderReference} · {formatPrice(t.amount)}</option>)}
          </select></Field>
          <div className="catalog-two">
            <Field label="Refund type"><select value={type} onChange={e => {
              const nextType = e.target.value as RefundType;
              setType(nextType);
              if (nextType === 'full') setAmount(bal.remaining);
            }}>
              <option value="full">Full refund</option>
              <option value="partial">Partial refund</option>
              <option value="item">Item-based refund</option>
              <option value="delivery">Delivery charge refund</option>
            </select></Field>
            <Amount label="Refund amount (TZS)" value={amount} onChange={setAmount} />
          </div>
          <Field label="Reason"><select value={reason} onChange={e => setReason(e.target.value as RefundReason)}>
            {refundReasons.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          <Field label="Internal notes"><textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
        </Section>
      </div>
      <aside className="catalog-form-side">
        <Section title="Refund preview">
          <div className="ord-fin">
            <div><span>Original payment</span><span>{formatPrice(selectedTx?.amount ?? 0)}</span></div>
            <div><span>Completed refunds</span><span>{formatPrice(bal.completed)}</span></div>
            <div><span>Pending commitments</span><span>{formatPrice(bal.pending)}</span></div>
            <div className="ord-fin-total"><span>Max refundable</span><span>{formatPrice(bal.remaining)}</span></div>
            <div><span>Proposed refund</span><strong>{formatPrice(amount ?? 0)}</strong></div>
          </div>
          <p className="catalog-muted">Inventory is never automatically restocked by a refund. Use Returns Inspection to restock eligible items.</p>
        </Section>
      </aside>
    </div> : <section className="admin-panel admin-empty"><strong>No refundable transactions</strong><p>Only successful payments with a remaining refundable balance can be refunded.</p></section>}

    {confirmOpen && <ConfirmDialog
      title="Submit refund request?"
      action="Create refund request"
      cancel={() => setConfirmOpen(false)}
      confirm={async () => {
        const res = await mutate('refund-create', {
          idempotencyKey: crypto.randomUUID(),
          transactionId: txId, type, amount: amount ?? 0, reason, notes,
        }, 'Refund request created.');
        setConfirmOpen(false);
        if (res.ok && res.meta?.refundId) router.push(`/admin/payments/refunds/${res.meta.refundId}`);
      }}
      pending={pending}
    >
      <p>Requesting a <strong>{type}</strong> refund of <strong>{formatPrice(amount ?? 0)}</strong> against <code>{selectedTx?.reference}</code>. Creating a request does not mark funds returned.</p>
    </ConfirmDialog>}
  </div>;
}

export function RefundDetailView({ refundId, initialPayments, initialOrders }: { refundId: string; initialPayments: PaymentsState; initialOrders: OrdersState }) {
  const { payments, pending, feedback, mutate } = usePaymentsMutation(initialPayments, initialOrders);
  const refund = payments.refunds.find(r => r.id === refundId)!;
  const [extRef, setExtRef] = useState(refund.externalRef);

  return <div className="inv-stack">
    <div className="no-print">
      <PageHeading
        title={`${refund.reference} · ${formatPrice(refund.amount)}`}
        description={`Order #${refund.orderReference} · Original ${refund.transactionReference} · ${reasonLabel.get(refund.reason) ?? refund.reason}`}
        back={{ href: '/admin/payments/refunds', label: 'Refunds' }}
        actions={<>
          <RefundBadge status={refund.status} />
          {refund.status === 'completed' && <button type="button" className="catalog-button" onClick={() => window.print()}><Printer size={15} />Print refund confirmation</button>}
          {(refund.status === 'requested' || refund.status === 'under-review') && <>
            <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('refund-transition', { refundId: refund.id, nextStatus: 'approved' }, 'Refund approved (funds not yet returned).')}>Approve</button>
            <button type="button" className="catalog-button catalog-text-danger" disabled={pending} onClick={() => void mutate('refund-transition', { refundId: refund.id, nextStatus: 'rejected' }, 'Refund rejected.')}>Reject</button>
          </>}
          {refund.status === 'approved' && <button type="button" className="catalog-button" disabled={pending} onClick={() => void mutate('refund-transition', { refundId: refund.id, nextStatus: 'processing' }, 'Marked processing.')}>Mark processing</button>}
          {(refund.status === 'approved' || refund.status === 'processing') && <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('refund-transition', { refundId: refund.id, nextStatus: 'completed', externalRef: extRef }, 'Manual development refund completion recorded.')}>Complete refund (dev)</button>}
        </>}
      />
    </div>
    <PaymentsSubnav />
    {feedback}

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title={refund.status === 'completed' ? 'Refund confirmation summary' : 'Refund details'} description="Financial refunds remain independent of physical inventory restocking.">
          <dl className="inv-dl">
            <div><dt>Refund reference</dt><dd><code>{refund.reference}</code></dd></div>
            <div><dt>Original transaction</dt><dd><Link className="catalog-link" href={`/admin/payments/${refund.transactionId}`}><code>{refund.transactionReference}</code></Link></dd></div>
            <div><dt>Order</dt><dd><Link className="catalog-link" href={`/admin/orders/${refund.orderId}`}>#{refund.orderReference}</Link></dd></div>
            <div><dt>Customer</dt><dd>{refund.customerName}</dd></div>
            <div><dt>Refund amount</dt><dd><strong>{formatPrice(refund.amount)}</strong></dd></div>
            <div><dt>Method</dt><dd>{refund.method}</dd></div>
            <div><dt>Completion date</dt><dd>{refund.completedAt ? formatDateTime.format(new Date(refund.completedAt)) : 'Not completed'}</dd></div>
            <div><dt>External reference</dt><dd>{refund.externalRef || '—'}</dd></div>
          </dl>
          {refund.status !== 'completed' && refund.status !== 'rejected' && refund.status !== 'cancelled' && (
            <Field label="Manual refund payout reference (optional)"><input value={extRef} placeholder="e.g. RFD-MPESA-01" onChange={e => setExtRef(e.target.value)} /></Field>
          )}
        </Section>

        <Section title="Refund timeline">
          <ul className="ord-timeline">
            {refund.events.map(ev => <li key={ev.id}><span className="ord-dot" aria-hidden="true" /><div><strong>{ev.title}</strong>{ev.detail && <p>{ev.detail}</p>}<small>{formatDateTime.format(new Date(ev.at))} · {ev.actor}</small></div></li>)}
          </ul>
        </Section>
      </div>
    </div>
  </div>;
}

export function PaymentSettingsView({ initialPayments, initialOrders, delivery }: {
  initialPayments: PaymentsState;
  initialOrders: OrdersState;
  delivery: DeliveryState;
}) {
  const { payments, pending, feedback, mutate } = usePaymentsMutation(initialPayments, initialOrders);
  const [settings, setSettings] = useState<PaymentSettings>(payments.settings);

  return <div className="inv-stack">
    <PageHeading
      title="Payment settings"
      description="Configure enabled payment methods, COD eligibility, and provider environments. Production credentials remain server-side only."
      actions={<button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('settings-save', settings, 'Payment settings saved.')}>
        {pending ? 'Saving…' : 'Save settings'}
      </button>}
    />
    <PaymentsSubnav />
    {feedback}

    <Section title="Payment methods">
      <div style={{ display: 'grid', gap: 10 }}>
        {settings.methods.map((m, idx) => <div key={m.id} className="ord-note" style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{m.displayName}</strong>
            <Check label="Enabled" checked={m.enabled} onChange={enabled => setSettings(s => ({ ...s, methods: s.methods.map((row, i) => i === idx ? { ...row, enabled } : row) }))} />
          </div>
          <div className="catalog-three">
            <Amount label="Min amount (TZS)" value={m.minAmount} optional onChange={minAmount => setSettings(s => ({ ...s, methods: s.methods.map((row, i) => i === idx ? { ...row, minAmount } : row) }))} />
            <Amount label="Max amount (TZS)" value={m.maxAmount} optional onChange={maxAmount => setSettings(s => ({ ...s, methods: s.methods.map((row, i) => i === idx ? { ...row, maxAmount } : row) }))} />
            <Amount label="Timeout (minutes)" value={m.timeoutMinutes} onChange={v => setSettings(s => ({ ...s, methods: s.methods.map((row, i) => i === idx ? { ...row, timeoutMinutes: v ?? 0 } : row) }))} />
          </div>
          <Field label="Customer instructions"><input value={m.instructions} onChange={e => setSettings(s => ({ ...s, methods: s.methods.map((row, i) => i === idx ? { ...row, instructions: e.target.value } : row) }))} /></Field>
        </div>)}
      </div>
    </Section>

    <Section title="Payment providers (server-side credentials)" description="API keys and webhook secrets are never stored in browser state or public variables.">
      <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr><th>Provider</th><th>Environment</th><th>Configuration status</th><th>Last check</th></tr></thead>
          <tbody>
            {settings.providers.map((p, idx) => <tr key={p.id}>
              <th scope="row">{p.name}</th>
              <td><select value={p.environment} onChange={e => setSettings(s => ({ ...s, providers: s.providers.map((row, i) => i === idx ? { ...row, environment: e.target.value as 'sandbox' | 'production' } : row) }))}>
                <option value="sandbox">Sandbox</option><option value="production">Production</option>
              </select></td>
              <td><span className="admin-status" data-tone={p.configured ? 'success' : 'neutral'}><i aria-hidden="true" />{p.configured ? 'Configured' : 'Not connected'}</span></td>
              <td>{p.lastCheckedAt ?? 'Never'}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </Section>

    <Section title="Cash on delivery (COD)" description="Disabled by default until explicitly enabled with eligible zones and limits.">
      <Check label="Enable cash on delivery" checked={settings.cod.enabled} onChange={enabled => setSettings(s => ({ ...s, cod: { ...s.cod, enabled } }))} />
      {settings.cod.enabled && <>
        <div className="catalog-two">
          <Amount label="Max order value (TZS)" value={settings.cod.maxOrderValue} optional onChange={maxOrderValue => setSettings(s => ({ ...s, cod: { ...s.cod, maxOrderValue } }))} />
          <Amount label="Additional COD fee (TZS)" value={settings.cod.additionalFee} onChange={v => setSettings(s => ({ ...s, cod: { ...s.cod, additionalFee: v ?? 0 } }))} />
        </div>
        <Check label="Allow COD for personalized jerseys" checked={settings.cod.allowPersonalized} onChange={allowPersonalized => setSettings(s => ({ ...s, cod: { ...s.cod, allowPersonalized } }))} />
        {delivery.zones.length > 0 && <div style={{ display: 'grid', gap: 6 }}>
          <strong style={{ fontSize: 12 }}>Eligible delivery zones</strong>
          {delivery.zones.map(z => <Check key={z.id} label={z.name} checked={settings.cod.eligibleZoneIds.includes(z.id)} onChange={checked =>
            setSettings(s => ({ ...s, cod: { ...s.cod, eligibleZoneIds: checked ? [...s.cod.eligibleZoneIds, z.id] : s.cod.eligibleZoneIds.filter(id => id !== z.id) } }))} />)}
        </div>}
      </>}
    </Section>
  </div>;
}
