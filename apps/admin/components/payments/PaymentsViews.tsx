'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowDownToLine, Plus, Printer, Search, Upload } from 'lucide-react';
import { formatPrice } from '../../lib/commerce';
import type { OrdersState } from '../../lib/orders/model';
import {
  orderPaymentBalance,
  paymentAttemptStatuses,
  paymentMethods,
  paymentProviders,
  reconciliationStatuses,
  refundableBalance,
  refundStatuses,
  summarizePayments,
  summarizeReconciliation,
  type PaymentAttemptStatus,
  type PaymentMethodId,
  type PaymentProviderId,
  type PaymentsState,
  type ReconciliationStatus,
  type RefundStatus,
} from '../../lib/payments/model';
import { exportTransactionsCsv } from '../../lib/payments/operations';
import { Amount, Check, Field, PageHeading, Section } from '../catalogue/Controls';
import { downloadText, Drawer } from '../inventory/InventoryShell';

const methodLabel = new Map<string, string>(paymentMethods);
const providerLabel = new Map<string, string>(paymentProviders);
const statusLabel = new Map<string, string>(paymentAttemptStatuses);
const reconLabel = new Map<string, string>(reconciliationStatuses);
const refundStatusLabel = new Map<string, string>(refundStatuses);
const formatDateTime = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' });

export function PaymentsSubnav({ reviewCount }: { reviewCount?: number }) {
  const path = usePathname();
  const items = [
    { href: '/admin/payments', label: 'Transactions', exact: true },
    { href: '/admin/payments/reconciliation', label: 'Reconciliation', badge: reviewCount },
    { href: '/admin/payments/refunds', label: 'Refunds' },
    { href: '/admin/payments/settings', label: 'Settings' },
  ];
  return <nav className="inv-subnav no-print" aria-label="Payments sections">
    {items.map(item => {
      const active = item.exact
        ? path === item.href || (/^\/admin\/payments\/[^/]+$/.test(path) && !['/admin/payments/reconciliation', '/admin/payments/refunds', '/admin/payments/settings'].includes(path))
        : path === item.href || path.startsWith(item.href + '/');
      return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}>
        {item.label}
        {item.badge !== undefined && item.badge > 0 && <span className="inv-subnav-badge">{item.badge}</span>}
      </Link>;
    })}
  </nav>;
}

export function TxStatusBadge({ status }: { status: PaymentAttemptStatus }) {
  const tone = status === 'successful' ? 'success' : status === 'failed' || status === 'expired' ? 'danger' : status === 'cancelled' ? 'neutral' : 'warning';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{statusLabel.get(status) ?? status}</span>;
}

export function ReconBadge({ status }: { status: ReconciliationStatus }) {
  const tone = status === 'matched' || status === 'reviewed' ? 'success' : status === 'discrepancy' || status === 'duplicate' ? 'danger' : 'neutral';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{reconLabel.get(status) ?? status}</span>;
}

export function RefundBadge({ status }: { status: RefundStatus }) {
  const tone = status === 'completed' ? 'success' : status === 'failed' || status === 'rejected' ? 'danger' : status === 'cancelled' ? 'neutral' : 'warning';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{refundStatusLabel.get(status) ?? status}</span>;
}

export function usePaymentsMutation(initialPayments: PaymentsState, initialOrders: OrdersState) {
  const [payments, setPayments] = useState(initialPayments);
  const [orders, setOrders] = useState(initialOrders);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const router = useRouter();

  async function mutate(action: string, payload: unknown, successMessage: string) {
    if (pending) return { ok: false as const };
    setPending(true);
    setNotice(undefined);
    try {
      const response = await fetch('/admin-api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: payments.revision, action, payload }),
      });
      const result = await response.json();
      if (!response.ok) {
        setNotice({ text: result.error || 'Payment update failed.', error: true });
        return { ok: false as const, error: result.error as string };
      }
      setPayments(result.payments);
      if (result.orders) setOrders(result.orders);
      setNotice({ text: successMessage });
      router.refresh();
      return { ok: true as const, payments: result.payments as PaymentsState, meta: result.meta as Record<string, string> | undefined };
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : 'Payment update failed.', error: true });
      return { ok: false as const };
    } finally {
      setPending(false);
    }
  }

  const feedback = notice && <div className={`catalog-feedback ${notice.error ? 'catalog-alert' : ''}`} role={notice.error ? 'alert' : 'status'}>{notice.text}</div>;
  return { payments, orders, pending, feedback, mutate };
}

export function PaymentsListing({ initialPayments, initialOrders }: { initialPayments: PaymentsState; initialOrders: OrdersState }) {
  const { payments, orders, pending, feedback, mutate } = usePaymentsMutation(initialPayments, initialOrders);
  const [tab, setTab] = useState<'all' | 'successful' | 'pending' | 'failed' | 'under-review' | 'refunded'>('all');
  const [query, setQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [reconFilter, setReconFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [recordOpen, setRecordOpen] = useState(false);
  const [orderId, setOrderId] = useState(orders.orders[0]?.id ?? '');
  const [method, setMethod] = useState<PaymentMethodId>('m-pesa');
  const [amount, setAmount] = useState<number | null>(orders.orders[0]?.total ?? 0);
  const [providerRef, setProviderRef] = useState('');
  const [notes, setNotes] = useState('');
  const [allowOver, setAllowOver] = useState(false);

  const summary = summarizePayments(payments, from || undefined, to || undefined);
  const refundedTxIds = new Set(payments.refunds.filter(r => r.status === 'completed').map(r => r.transactionId));

  const filtered = payments.transactions.filter(t => {
    if (tab === 'successful' && t.status !== 'successful') return false;
    if (tab === 'pending' && !['created', 'pending', 'requires-action'].includes(t.status)) return false;
    if (tab === 'failed' && t.status !== 'failed' && t.status !== 'expired') return false;
    if (tab === 'under-review' && t.status !== 'under-review') return false;
    if (tab === 'refunded' && !refundedTxIds.has(t.id)) return false;
    if (methodFilter && t.method !== methodFilter) return false;
    if (reconFilter && t.reconciliationStatus !== reconFilter) return false;
    if (from && t.createdAt.slice(0, 10) < from) return false;
    if (to && t.createdAt.slice(0, 10) > to) return false;
    if (query.trim()) {
      const hay = `${t.reference} ${t.orderReference} ${t.customerName} ${t.providerReference} ${t.method}`.toLowerCase();
      if (!hay.includes(query.trim().toLowerCase())) return false;
    }
    return true;
  });

  const selectedOrder = orders.orders.find(o => o.id === orderId);
  const selectedBal = selectedOrder ? orderPaymentBalance(selectedOrder, payments.transactions, payments.refunds) : null;

  return <div className="catalog-listing">
    <PageHeading
      title="Payments"
      description="Monitor transactions, payment statuses and order payments."
      actions={<>
        <button type="button" className="catalog-button" disabled={!filtered.length} onClick={() => downloadText('jerseytz-transactions.csv', exportTransactionsCsv(filtered))}>
          <ArrowDownToLine size={15} />Export transactions
        </button>
        <Link className="catalog-button" href="/admin/payments/settings">Payment settings</Link>
        <button type="button" className="catalog-button catalog-primary" disabled={!orders.orders.length} onClick={() => {
          const first = orders.orders.find(o => o.status === 'open') ?? orders.orders[0];
          if (first) {
            setOrderId(first.id);
            const b = orderPaymentBalance(first, payments.transactions, payments.refunds);
            setAmount(b.outstanding || first.total);
          }
          setRecordOpen(true);
        }}><Plus size={15} />Record manual payment</button>
      </>}
    />
    <PaymentsSubnav reviewCount={summary.reviewCount} />
    {feedback}

    <dl className="inv-summary" aria-label="Payment summary">
      <div className="inv-stat"><dt>Gross successful payments</dt><dd>{formatPrice(summary.grossSuccessful)}</dd><small>Confirmed collected</small></div>
      <div className="inv-stat"><dt>Pending payments</dt><dd>{formatPrice(summary.pendingAmount)}</dd><small>Not counted as collected</small></div>
      <div className="inv-stat"><dt>Failed / expired</dt><dd>{summary.failedCount}</dd><small>Attempts</small></div>
      <div className="inv-stat"><dt>Recorded refunds</dt><dd>{formatPrice(summary.recordedRefunds)}</dd><small>Completed refunds</small></div>
      <div className="inv-stat"><dt>Net collected payments</dt><dd>{formatPrice(summary.netCollected)}</dd><small>Gross minus refunds</small></div>
    </dl>

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-tabs" role="group" aria-label="Payment status tabs">
        {([
          ['all', 'All transactions', payments.transactions.length],
          ['successful', 'Successful', payments.transactions.filter(t => t.status === 'successful').length],
          ['pending', 'Pending', payments.transactions.filter(t => ['created', 'pending', 'requires-action'].includes(t.status)).length],
          ['failed', 'Failed', payments.transactions.filter(t => t.status === 'failed' || t.status === 'expired').length],
          ['under-review', 'Under review', payments.transactions.filter(t => t.status === 'under-review').length],
          ['refunded', 'Refunded', refundedTxIds.size],
        ] as const).map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}<span>{count}</span>
          </button>
        ))}
      </div>

      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={query} placeholder="Search transaction ref, order, customer or provider ref" onChange={e => setQuery(e.target.value)} />
        </label>
        <div className="catalog-actions">
          <Field label="Method"><select value={methodFilter} onChange={e => setMethodFilter(e.target.value)}>
            <option value="">All</option>{paymentMethods.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          <Field label="Reconciliation"><select value={reconFilter} onChange={e => setReconFilter(e.target.value)}>
            <option value="">All</option>{reconciliationStatuses.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          <Field label="From"><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></Field>
          <Field label="To"><input type="date" value={to} onChange={e => setTo(e.target.value)} /></Field>
        </div>
      </div>

      {filtered.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Transaction</th><th>Order</th><th>Customer</th><th>Method</th><th className="inv-num">Amount</th>
            <th>Status</th><th>Reconciliation</th><th>Date</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {filtered.map(tx => <tr key={tx.id}>
              <th scope="row"><Link className="catalog-link" href={`/admin/payments/${tx.id}`}><code>{tx.reference}</code></Link></th>
              <td><Link href={`/admin/orders/${tx.orderId}`}>#{tx.orderReference}</Link></td>
              <td>{tx.customerName}</td>
              <td>{methodLabel.get(tx.method) ?? tx.method}</td>
              <td className="inv-num"><strong>{formatPrice(tx.amount)}</strong></td>
              <td><TxStatusBadge status={tx.status} /></td>
              <td><ReconBadge status={tx.reconciliationStatus} /></td>
              <td>{formatDateTime.format(new Date(tx.createdAt))}</td>
              <td><Link className="catalog-button" href={`/admin/payments/${tx.id}`}>Inspect</Link></td>
            </tr>)}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No payment transactions found</strong>
        <p>Record a manual development payment against an existing order or adjust your filters.</p>
      </div>}
    </section>

    {recordOpen && <Drawer
      title="Record manual development payment"
      onClose={() => setRecordOpen(false)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => setRecordOpen(false)}>Cancel</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending || !orderId || !amount} onClick={async () => {
          const res = await mutate('tx-create', {
            idempotencyKey: crypto.randomUUID(),
            orderId, method, provider: 'manual', source: 'manual',
            amount: amount ?? 0, status: 'successful', providerReference: providerRef, notes,
            allowOverpaymentReview: allowOver,
          }, 'Manual payment recorded.');
          if (res.ok) { setRecordOpen(false); setProviderRef(''); setNotes(''); setAllowOver(false); }
        }}>{pending ? 'Recording…' : 'Record payment'}</button>
      </>}
    >
      <p className="catalog-muted">Explicitly logged as a manual development payment (not provider-verified). Duplicate references and overpayments are flagged for review.</p>
      <Field label="Order"><select value={orderId} onChange={e => {
        setOrderId(e.target.value);
        const ord = orders.orders.find(o => o.id === e.target.value);
        if (ord) setAmount(orderPaymentBalance(ord, payments.transactions, payments.refunds).outstanding);
      }}>
        {orders.orders.map(o => <option key={o.id} value={o.id}>#{o.reference} · {formatPrice(o.total)} ({o.paymentStatus})</option>)}
      </select></Field>
      {selectedOrder && selectedBal && <div className="ord-fin ord-note">
        <div><span>Order total</span><span>{formatPrice(selectedOrder.total)}</span></div>
        <div><span>Previously paid</span><span>{formatPrice(selectedBal.collected)}</span></div>
        <div><span>Outstanding balance</span><strong>{formatPrice(selectedBal.outstanding)}</strong></div>
      </div>}
      <Field label="Payment method"><select value={method} onChange={e => setMethod(e.target.value as PaymentMethodId)}>
        {paymentMethods.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select></Field>
      <Amount label="Amount received (TZS)" value={amount} onChange={setAmount} />
      <Field label="External / provider reference (optional)"><input value={providerRef} placeholder="e.g. MPESA-TX-001" onChange={e => setProviderRef(e.target.value)} /></Field>
      <Field label="Internal notes"><textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      {selectedBal && (amount ?? 0) > selectedBal.outstanding && <Check label="Acknowledge overpayment (will flag transaction for review)" checked={allowOver} onChange={setAllowOver} />}
    </Drawer>}
  </div>;
}

export function PaymentDetailView({ txId, initialPayments, initialOrders }: { txId: string; initialPayments: PaymentsState; initialOrders: OrdersState }) {
  const { payments, orders, pending, feedback, mutate } = usePaymentsMutation(initialPayments, initialOrders);
  const tx = payments.transactions.find(t => t.id === txId)!;
  const order = orders.orders.find(o => o.id === tx.orderId);
  const refBal = refundableBalance(tx, payments.refunds);
  const [reconRef, setReconRef] = useState(tx.reconciliationReference);
  const [reconNote, setReconNote] = useState('');

  return <div className="inv-stack">
    <div className="no-print">
      <PageHeading
        title={`${tx.reference} · ${formatPrice(tx.amount)}`}
        description={`${methodLabel.get(tx.method) ?? tx.method} · ${providerLabel.get(tx.provider) ?? tx.provider} · ${formatDateTime.format(new Date(tx.createdAt))}`}
        back={{ href: '/admin/payments', label: 'Payments' }}
        actions={<>
          <TxStatusBadge status={tx.status} />
          <ReconBadge status={tx.reconciliationStatus} />
          <Link className="catalog-button" href={`/admin/orders/${tx.orderId}`}>View order #{tx.orderReference}</Link>
          <button type="button" className="catalog-button" onClick={() => window.print()}><Printer size={15} />Print confirmation</button>
          {tx.status === 'under-review' && <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('tx-transition', { transactionId: tx.id, nextStatus: 'successful', note: 'Approved after review' }, 'Transaction confirmed.')}>Approve payment</button>}
          {tx.status === 'successful' && refBal.remaining > 0 && <Link className="catalog-button catalog-primary" href={`/admin/payments/refunds/new?tx=${tx.id}`}>Request refund</Link>}
        </>}
      />
    </div>
    <PaymentsSubnav />
    {feedback}

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title="Payment confirmation summary" description="Not a fiscal tax receipt. Provider fees and settlement amounts are shown only when actually known.">
          <dl className="inv-dl">
            <div><dt>Internal reference</dt><dd><code>{tx.reference}</code></dd></div>
            <div><dt>Provider reference</dt><dd>{tx.providerReference || '—'}</dd></div>
            <div><dt>Order reference</dt><dd>#{tx.orderReference}</dd></div>
            <div><dt>Customer</dt><dd>{tx.customerName}</dd></div>
            <div><dt>Payment method</dt><dd>{methodLabel.get(tx.method) ?? tx.method}</dd></div>
            <div><dt>Payment source</dt><dd>{tx.source === 'manual' ? 'Manual development record' : 'Online attempt'}</dd></div>
            <div><dt>Transaction amount</dt><dd><strong>{formatPrice(tx.amount)}</strong></dd></div>
            <div><dt>Provider fee</dt><dd>{tx.providerFee !== null ? formatPrice(tx.providerFee) : 'Unavailable'}</dd></div>
            <div><dt>Completed refunds</dt><dd>{formatPrice(refBal.completed)}</dd></div>
            <div><dt>Remaining refundable</dt><dd><strong>{formatPrice(refBal.remaining)}</strong></dd></div>
            <div><dt>Attempt ID (sanitized)</dt><dd><code>{tx.attemptId.slice(0, 12)}</code></dd></div>
            <div><dt>Confirmed at</dt><dd>{tx.confirmedAt ? formatDateTime.format(new Date(tx.confirmedAt)) : 'Pending'}</dd></div>
          </dl>
          {tx.overpaymentFlag && <p className="catalog-alert">Overpayment flagged: recorded amount exceeded the order outstanding balance.</p>}
          {tx.duplicateFlag && <p className="catalog-alert">Duplicate reference flagged: another transaction shares this provider reference.</p>}
        </Section>

        <Section title="Payment timeline">
          <ul className="ord-timeline">
            {tx.events.map(ev => <li key={ev.id}>
              <span className="ord-dot" aria-hidden="true" />
              <div><strong>{ev.title}</strong>{ev.detail && <p>{ev.detail}</p>}<small>{formatDateTime.format(new Date(ev.at))} · {ev.actor}</small></div>
            </li>)}
          </ul>
        </Section>
      </div>

      <aside className="catalog-form-side no-print">
        <Section title="Reconciliation review">
          <Field label="Reconciliation reference"><input value={reconRef} placeholder="e.g. BANK-2026-11" onChange={e => setReconRef(e.target.value)} /></Field>
          <Field label="Review note"><textarea rows={2} value={reconNote} onChange={e => setReconNote(e.target.value)} /></Field>
          <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => void mutate('tx-reconcile', { transactionId: tx.id, status: 'reviewed', reconciliationReference: reconRef, note: reconNote }, 'Marked reconciled & reviewed.')}>Confirm match</button>
            <button type="button" className="catalog-button catalog-text-danger" disabled={pending} onClick={() => void mutate('tx-reconcile', { transactionId: tx.id, status: 'discrepancy', reconciliationReference: reconRef, note: reconNote }, 'Discrepancy flagged.')}>Flag discrepancy</button>
          </div>
        </Section>

        {order && <Section title="Associated order">
          <div className="ord-fin">
            <div><span>Order total</span><span>{formatPrice(order.total)}</span></div>
            <div><span>Amount paid</span><span>{formatPrice(order.amountPaid)}</span></div>
            <div><span>Refunded</span><span>{formatPrice(order.amountRefunded)}</span></div>
          </div>
          <Link className="catalog-link" href={`/admin/orders/${order.id}`}>Open order #{order.reference} →</Link>
        </Section>}
      </aside>
    </div>
  </div>;
}

export function ReconciliationView({ initialPayments, initialOrders, focusId }: {
  initialPayments: PaymentsState;
  initialOrders: OrdersState;
  focusId?: string;
}) {
  const { payments, pending, feedback, mutate } = usePaymentsMutation(initialPayments, initialOrders);
  const summary = summarizeReconciliation(payments);
  const [importOpen, setImportOpen] = useState(false);
  const [provider, setProvider] = useState<PaymentProviderId>('selcom');
  const [csvText, setCsvText] = useState('');

  const focusStatement = focusId ? payments.statementImports.find(s => s.id === focusId) : undefined;

  return <div className="inv-stack">
    <PageHeading
      title={focusStatement ? `Statement ${focusStatement.reference}` : 'Payment reconciliation'}
      description="Compare internal payment records with provider statements and flag discrepancies without silently mutating history."
      back={focusStatement ? { href: '/admin/payments/reconciliation', label: 'Reconciliation' } : undefined}
      actions={<button type="button" className="catalog-button catalog-primary" onClick={() => setImportOpen(true)}><Upload size={15} />Import statement CSV</button>}
    />
    <PaymentsSubnav reviewCount={summary.needsReview} />
    {feedback}

    <dl className="inv-summary">
      <div className="inv-stat"><dt>Matched / reviewed</dt><dd>{summary.matched}</dd></div>
      <div className="inv-stat"><dt>Unreconciled</dt><dd>{summary.unmatched}</dd></div>
      <div className="inv-stat"><dt>Discrepancies</dt><dd>{summary.discrepancies}</dd></div>
      <div className="inv-stat"><dt>Duplicate refs</dt><dd>{summary.duplicates}</dd></div>
      <div className="inv-stat"><dt>Needs review</dt><dd>{summary.needsReview}</dd></div>
    </dl>

    {focusStatement ? <Section title={`Imported rows (${focusStatement.totalRows})`} description={`Provider: ${focusStatement.provider} · Imported ${formatDateTime.format(new Date(focusStatement.importedAt))}`}>
      <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr><th>Line</th><th>Provider ref</th><th>Order ref</th><th className="inv-num">Amount</th><th>Status</th><th>Details</th></tr></thead>
          <tbody>
            {focusStatement.rows.map(row => <tr key={`${row.line}-${row.providerReference}`}>
              <td>{row.line}</td>
              <td><code>{row.providerReference || '—'}</code></td>
              <td>{row.orderReference || '—'}</td>
              <td className="inv-num">{formatPrice(row.amount)}</td>
              <td>{row.status}</td>
              <td>{row.message}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </Section> : <>
      <section className="admin-panel catalog-table-panel">
        {payments.transactions.length ? <div className="admin-table-scroll">
          <table className="admin-table catalog-table">
            <thead><tr>
              <th>Transaction</th><th>Provider ref</th><th>Order</th><th className="inv-num">Amount</th>
              <th>Status</th><th>Reconciliation</th><th>Actions</th>
            </tr></thead>
            <tbody>
              {payments.transactions.map(tx => <tr key={tx.id}>
                <th scope="row"><Link className="catalog-link" href={`/admin/payments/${tx.id}`}><code>{tx.reference}</code></Link></th>
                <td><code>{tx.providerReference || '—'}</code></td>
                <td>#{tx.orderReference}</td>
                <td className="inv-num">{formatPrice(tx.amount)}</td>
                <td><TxStatusBadge status={tx.status} /></td>
                <td><ReconBadge status={tx.reconciliationStatus} /></td>
                <td>
                  <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
                    <button type="button" className="catalog-button" disabled={pending} onClick={() => void mutate('tx-reconcile', { transactionId: tx.id, status: 'reviewed' }, `Reviewed ${tx.reference}.`)}>Confirm</button>
                    <button type="button" className="catalog-button catalog-text-danger" disabled={pending} onClick={() => void mutate('tx-reconcile', { transactionId: tx.id, status: 'discrepancy' }, `Flagged discrepancy on ${tx.reference}.`)}>Flag</button>
                  </div>
                </td>
              </tr>)}
            </tbody>
          </table>
        </div> : <div className="admin-empty catalog-empty"><strong>No transactions to reconcile</strong><p>Recorded payment transactions will appear here for reconciliation.</p></div>}
      </section>

      {payments.statementImports.length > 0 && <Section title="Recent statement imports">
        {payments.statementImports.map(st => <div key={st.id} className="catalog-picker-row">
          <span><Link className="catalog-link" href={`/admin/payments/reconciliation/${st.id}`}><code>{st.reference}</code> · {st.provider}</Link><small>{st.matchedCount} matched, {st.discrepancyCount} discrepancies, {st.unmatchedCount} unmatched</small></span>
          <span>{formatDateTime.format(new Date(st.importedAt))}</span>
        </div>)}
      </Section>}
    </>}

    {importOpen && <Drawer
      title="Import provider statement CSV"
      onClose={() => setImportOpen(false)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => setImportOpen(false)}>Cancel</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending || !csvText.trim()} onClick={async () => {
          const res = await mutate('statement-import', { provider, csvText }, 'Statement imported and matched for review.');
          if (res.ok) { setImportOpen(false); setCsvText(''); }
        }}>{pending ? 'Importing…' : 'Import & match'}</button>
      </>}
    >
      <p className="catalog-muted">Columns: <code>provider_reference,order_reference,amount,date</code>. Importing matches references for review and never automatically marks unpaid orders as paid.</p>
      <button type="button" className="catalog-button" onClick={() => downloadText('jerseytz-statement-template.csv', 'provider_reference,order_reference,amount,date\nMPESA-TX-001,JTZ-1001,65000,2026-11-30')}>Download CSV template</button>
      <Field label="Provider"><select value={provider} onChange={e => setProvider(e.target.value as PaymentProviderId)}>
        {paymentProviders.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select></Field>
      <Field label="CSV file"><input type="file" accept=".csv,text/csv" onChange={async e => { const f = e.target.files?.[0]; if (f) setCsvText(await f.text()); }} /></Field>
      <Field label="Or paste CSV rows"><textarea rows={5} value={csvText} placeholder="provider_reference,order_reference,amount,date" onChange={e => setCsvText(e.target.value)} /></Field>
    </Drawer>}
  </div>;
}
