import { randomUUID } from 'node:crypto';
import { customerFullName, type OrdersState } from '../orders/model.ts';
import {
  orderPaymentBalance,
  refundableBalance,
  type PaymentAttemptStatus,
  type PaymentMethodId,
  type PaymentProviderId,
  type PaymentSettings,
  type PaymentsState,
  type PaymentTransaction,
  type ReconciliationStatus,
  type RefundReason,
  type RefundRecord,
  type RefundStatus,
  type RefundType,
  type StatementImport,
  type StatementImportRow,
} from './model.ts';

export class PaymentError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const natural = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000;

function nextSeq(state: PaymentsState, prefix: string): string {
  state.sequence += 1;
  return `${prefix}-${state.sequence}`;
}

function seenKey(state: PaymentsState, key?: string): boolean {
  if (!key) return false;
  if (state.processedKeys.includes(key)) return true;
  state.processedKeys = [key, ...state.processedKeys].slice(0, 250);
  return false;
}

function addEvent(
  target: { events: PaymentTransaction['events'] },
  type: string,
  title: string,
  detail: string,
) {
  target.events.unshift({
    id: randomUUID(),
    at: new Date().toISOString(),
    type,
    title,
    detail,
    actor: 'Local development',
  });
}

const allowedPaymentTransitions: Record<PaymentAttemptStatus, readonly PaymentAttemptStatus[]> = {
  created: ['pending', 'requires-action', 'successful', 'failed', 'cancelled'],
  pending: ['requires-action', 'successful', 'failed', 'expired', 'cancelled', 'under-review'],
  'requires-action': ['pending', 'successful', 'failed', 'expired', 'cancelled'],
  'under-review': ['successful', 'failed', 'cancelled'],
  successful: [],
  failed: [],
  expired: [],
  cancelled: [],
};

function syncOrderPayment(orders: OrdersState, state: PaymentsState, orderId: string, now: string) {
  const order = orders.orders.find(o => o.id === orderId);
  if (!order) return;
  const bal = orderPaymentBalance(order, state.transactions, state.refunds);
  order.amountPaid = bal.collected;
  order.amountRefunded = bal.refunded;
  if (bal.refunded > 0 && bal.refunded >= bal.collected) order.paymentStatus = 'refunded';
  else if (bal.refunded > 0) order.paymentStatus = 'partially-refunded';
  else if (bal.collected >= order.total && order.total > 0) order.paymentStatus = 'paid';
  else if (state.transactions.some(t => t.orderId === order.id && t.status === 'under-review'))
    order.paymentStatus = 'under-review';
  else if (
    state.transactions.some(t => t.orderId === order.id && t.status === 'failed') &&
    bal.collected === 0
  )
    order.paymentStatus = 'failed';
  else order.paymentStatus = 'pending';
  order.updatedAt = now;
}

export function createPaymentTransaction(
  currentPayments: PaymentsState,
  currentOrders: OrdersState,
  input: {
    idempotencyKey?: string;
    orderId: string;
    method: PaymentMethodId;
    provider?: PaymentProviderId;
    source: 'online' | 'manual';
    amount: number;
    status: PaymentAttemptStatus;
    providerReference?: string;
    notes?: string;
    allowOverpaymentReview?: boolean;
  },
): { payments: PaymentsState; orders: OrdersState; transaction: PaymentTransaction } {
  if (!natural(input.amount) || input.amount <= 0)
    throw new PaymentError('Payment amount must be a positive whole TZS amount.');
  const payments = structuredClone(currentPayments);
  const orders = structuredClone(currentOrders);
  if (seenKey(payments, input.idempotencyKey)) {
    return {
      payments: currentPayments,
      orders: currentOrders,
      transaction: currentPayments.transactions[0],
    };
  }

  const order = orders.orders.find(o => o.id === input.orderId);
  if (!order) throw new PaymentError('Associated order not found.', 404);
  if (order.status === 'cancelled' || order.status === 'archived') {
    throw new PaymentError('Cannot record a payment against a cancelled or archived order.');
  }

  const bal = orderPaymentBalance(order, payments.transactions, payments.refunds);
  const overpaymentFlag = input.amount > bal.outstanding && input.status === 'successful';
  if (overpaymentFlag && !input.allowOverpaymentReview) {
    throw new PaymentError(
      `Amount (TZS ${input.amount.toLocaleString('en-TZ')}) exceeds outstanding balance (TZS ${bal.outstanding.toLocaleString('en-TZ')}). Confirm overpayment review to record.`,
    );
  }

  const providerRef = (input.providerReference ?? '').trim().slice(0, 120);
  const duplicateFlag =
    !!providerRef &&
    payments.transactions.some(
      t => t.providerReference.toLowerCase() === providerRef.toLowerCase(),
    );
  const now = new Date().toISOString();

  const effectiveStatus: PaymentAttemptStatus =
    overpaymentFlag || duplicateFlag ? 'under-review' : input.status;
  const tx: PaymentTransaction = {
    id: randomUUID(),
    reference: nextSeq(payments, 'TXN'),
    orderId: order.id,
    orderReference: order.reference,
    customerName: customerFullName(order.customer),
    method: input.method,
    provider: input.provider ?? 'manual',
    source: input.source,
    amount: input.amount,
    currency: 'TZS',
    providerFee: null,
    netSettlement: null,
    status: effectiveStatus,
    reconciliationStatus: duplicateFlag ? 'duplicate' : 'unreconciled',
    reconciliationReference: '',
    providerReference: providerRef,
    attemptId: randomUUID(),
    failureReason: '',
    overpaymentFlag,
    duplicateFlag,
    notes: (input.notes ?? '').trim().slice(0, 1000),
    events: [],
    createdAt: now,
    confirmedAt: effectiveStatus === 'successful' ? now : null,
    updatedAt: now,
  };

  addEvent(
    tx,
    'payment-initiated',
    input.source === 'manual' ? 'Manual development payment recorded' : 'Payment attempt created',
    `${input.method} · TZS ${input.amount.toLocaleString('en-TZ')}${providerRef ? ` · Ref ${providerRef}` : ''}${overpaymentFlag ? ' · Flagged for overpayment review' : ''}${duplicateFlag ? ' · Duplicate reference flagged' : ''}`,
  );

  payments.transactions.unshift(tx);
  syncOrderPayment(orders, payments, order.id, now);
  if (effectiveStatus === 'successful') {
    order.timeline.unshift({
      id: randomUUID(),
      at: now,
      type: 'payment-confirmed',
      title: `Payment recorded (${tx.reference})`,
      detail: `${input.method} · TZS ${input.amount.toLocaleString('en-TZ')}`,
      actor: 'Local development',
      customerVisible: true,
    });
  }
  return { payments, orders, transaction: tx };
}

export function transitionPaymentStatus(
  currentPayments: PaymentsState,
  currentOrders: OrdersState,
  input: {
    transactionId: string;
    nextStatus: PaymentAttemptStatus;
    failureReason?: string;
    note?: string;
  },
): { payments: PaymentsState; orders: OrdersState } {
  const payments = structuredClone(currentPayments);
  const orders = structuredClone(currentOrders);
  const tx = payments.transactions.find(t => t.id === input.transactionId);
  if (!tx) throw new PaymentError('Payment transaction not found.', 404);
  if (!allowedPaymentTransitions[tx.status].includes(input.nextStatus)) {
    throw new PaymentError(`Cannot move payment from ${tx.status} to ${input.nextStatus}.`);
  }

  const now = new Date().toISOString();
  tx.status = input.nextStatus;
  if (input.nextStatus === 'successful') tx.confirmedAt = now;
  if (input.failureReason) tx.failureReason = input.failureReason.trim().slice(0, 300);
  tx.updatedAt = now;
  addEvent(
    tx,
    `payment-${input.nextStatus}`,
    `Status changed to ${input.nextStatus}`,
    input.note || input.failureReason || '',
  );
  syncOrderPayment(orders, payments, tx.orderId, now);
  return { payments, orders };
}

export function reconcileTransaction(
  currentPayments: PaymentsState,
  input: {
    transactionId: string;
    status: ReconciliationStatus;
    reconciliationReference?: string;
    note?: string;
  },
): PaymentsState {
  const payments = structuredClone(currentPayments);
  const tx = payments.transactions.find(t => t.id === input.transactionId);
  if (!tx) throw new PaymentError('Transaction not found.', 404);
  const now = new Date().toISOString();
  tx.reconciliationStatus = input.status;
  if (input.reconciliationReference !== undefined)
    tx.reconciliationReference = input.reconciliationReference.trim().slice(0, 120);
  tx.updatedAt = now;
  addEvent(
    tx,
    'payment-reconciled',
    `Reconciliation updated: ${input.status}`,
    input.note || tx.reconciliationReference || 'Reviewed by staff',
  );
  return payments;
}

export function importPaymentStatement(
  currentPayments: PaymentsState,
  input: { provider: PaymentProviderId; csvText: string },
): { payments: PaymentsState; statement: StatementImport } {
  const lines = input.csvText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (lines.length < 2)
    throw new PaymentError(
      'CSV statement must include a header row (provider_reference,order_reference,amount,date) and at least one row.',
    );
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
  const refIdx = headers.indexOf('provider_reference');
  const ordIdx = headers.indexOf('order_reference');
  const amtIdx = headers.indexOf('amount');
  const dateIdx = headers.indexOf('date');
  if (refIdx < 0 || amtIdx < 0)
    throw new PaymentError('CSV must include provider_reference and amount columns.');

  const payments = structuredClone(currentPayments);
  const seenRefs = new Set<string>();
  const rows: StatementImportRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.trim());
    const providerReference = cols[refIdx] ?? '';
    const orderReference = ordIdx >= 0 ? (cols[ordIdx] ?? '') : '';
    const amountRaw = cols[amtIdx] ?? '';
    const date = dateIdx >= 0 ? (cols[dateIdx] ?? '') : '';
    const amount = Number(amountRaw);

    if (!providerReference || !Number.isSafeInteger(amount) || amount < 0) {
      rows.push({
        line: i + 1,
        providerReference,
        orderReference,
        amount: 0,
        date,
        status: 'invalid',
        difference: 0,
        message: 'Invalid reference or amount.',
      });
      continue;
    }
    if (seenRefs.has(providerReference.toLowerCase())) {
      rows.push({
        line: i + 1,
        providerReference,
        orderReference,
        amount,
        date,
        status: 'duplicate',
        difference: 0,
        message: 'Duplicate reference in statement.',
      });
      continue;
    }
    seenRefs.add(providerReference.toLowerCase());

    const tx = payments.transactions.find(
      t =>
        (t.providerReference &&
          t.providerReference.toLowerCase() === providerReference.toLowerCase()) ||
        (orderReference && t.orderReference.toLowerCase() === orderReference.toLowerCase()),
    );

    if (!tx) {
      rows.push({
        line: i + 1,
        providerReference,
        orderReference,
        amount,
        date,
        status: 'unmatched',
        difference: amount,
        message: 'No matching internal transaction.',
      });
      continue;
    }
    const diff = amount - tx.amount;
    if (diff === 0) {
      // Note: statement import flags matched for review — does NOT auto-mark unpaid orders paid
      if (tx.reconciliationStatus === 'unreconciled') tx.reconciliationStatus = 'matched';
      rows.push({
        line: i + 1,
        providerReference,
        orderReference: tx.orderReference,
        amount,
        date,
        matchedTransactionId: tx.id,
        status: 'matched',
        difference: 0,
        message: `Matched ${tx.reference}.`,
      });
    } else {
      tx.reconciliationStatus = 'discrepancy';
      rows.push({
        line: i + 1,
        providerReference,
        orderReference: tx.orderReference,
        amount,
        date,
        matchedTransactionId: tx.id,
        status: 'discrepancy',
        difference: diff,
        message: `Amount differs from ${tx.reference} by TZS ${diff.toLocaleString('en-TZ')}.`,
      });
    }
  }

  const statement: StatementImport = {
    id: randomUUID(),
    reference: nextSeq(payments, 'STM'),
    provider: input.provider,
    importedAt: new Date().toISOString(),
    totalRows: rows.length,
    matchedCount: rows.filter(r => r.status === 'matched').length,
    discrepancyCount: rows.filter(r => r.status === 'discrepancy').length,
    unmatchedCount: rows.filter(r => r.status === 'unmatched').length,
    rows,
  };
  payments.statementImports.unshift(statement);
  return { payments, statement };
}

const allowedRefundTransitions: Record<RefundStatus, readonly RefundStatus[]> = {
  requested: ['under-review', 'approved', 'rejected', 'cancelled'],
  'under-review': ['approved', 'rejected', 'cancelled'],
  approved: ['processing', 'completed', 'cancelled'],
  processing: ['completed', 'failed'],
  failed: ['processing', 'cancelled'],
  completed: [],
  rejected: [],
  cancelled: [],
};

export function createRefundRequest(
  currentPayments: PaymentsState,
  currentOrders: OrdersState,
  input: {
    idempotencyKey?: string;
    transactionId: string;
    type: RefundType;
    amount: number;
    reason: RefundReason;
    returnRequestId?: string;
    notes?: string;
  },
): { payments: PaymentsState; refund: RefundRecord } {
  if (!natural(input.amount) || input.amount <= 0)
    throw new PaymentError('Refund amount must be a positive whole TZS amount.');
  const payments = structuredClone(currentPayments);
  if (seenKey(payments, input.idempotencyKey)) {
    return { payments: currentPayments, refund: currentPayments.refunds[0] };
  }

  const tx = payments.transactions.find(t => t.id === input.transactionId);
  if (!tx) throw new PaymentError('Original payment transaction not found.', 404);
  if (tx.status !== 'successful')
    throw new PaymentError('Refunds can only be requested against successful payments.');

  const bal = refundableBalance(tx, payments.refunds);
  if (input.amount > bal.remaining) {
    throw new PaymentError(
      `Refund amount (TZS ${input.amount.toLocaleString('en-TZ')}) exceeds remaining refundable balance (TZS ${bal.remaining.toLocaleString('en-TZ')}).`,
    );
  }

  const order = currentOrders.orders.find(o => o.id === tx.orderId);
  const now = new Date().toISOString();
  const refund: RefundRecord = {
    id: randomUUID(),
    reference: nextSeq(payments, 'RFD'),
    orderId: tx.orderId,
    orderReference: tx.orderReference,
    customerName: order ? customerFullName(order.customer) : tx.customerName,
    transactionId: tx.id,
    transactionReference: tx.reference,
    returnRequestId: input.returnRequestId ?? '',
    type: input.type,
    amount: input.amount,
    currency: 'TZS',
    reason: input.reason,
    status: 'requested',
    method: tx.method,
    externalRef: '',
    notes: (input.notes ?? '').trim().slice(0, 1000),
    events: [],
    createdAt: now,
    completedAt: null,
    updatedAt: now,
  };
  addEvent(
    refund,
    'refund-requested',
    'Refund requested',
    `${input.type} refund of TZS ${input.amount.toLocaleString('en-TZ')} (${input.reason}).`,
  );
  addEvent(
    tx,
    'refund-requested',
    `Refund ${refund.reference} requested`,
    `TZS ${input.amount.toLocaleString('en-TZ')}`,
  );
  payments.refunds.unshift(refund);
  return { payments, refund };
}

export function transitionRefundStatus(
  currentPayments: PaymentsState,
  currentOrders: OrdersState,
  input: { refundId: string; nextStatus: RefundStatus; externalRef?: string; note?: string },
): { payments: PaymentsState; orders: OrdersState } {
  const payments = structuredClone(currentPayments);
  const orders = structuredClone(currentOrders);
  const refund = payments.refunds.find(r => r.id === input.refundId);
  if (!refund) throw new PaymentError('Refund record not found.', 404);
  if (!allowedRefundTransitions[refund.status].includes(input.nextStatus)) {
    throw new PaymentError(
      `Cannot transition refund from ${refund.status} to ${input.nextStatus}.`,
    );
  }

  const now = new Date().toISOString();
  refund.status = input.nextStatus;
  if (input.externalRef) refund.externalRef = input.externalRef.trim().slice(0, 120);
  if (input.nextStatus === 'completed') refund.completedAt = now;
  refund.updatedAt = now;

  addEvent(
    refund,
    `refund-${input.nextStatus}`,
    `Refund ${input.nextStatus}`,
    input.note ||
      (input.nextStatus === 'completed'
        ? `Manual development completion${refund.externalRef ? ` · Ref ${refund.externalRef}` : ''}`
        : ''),
  );

  // Only completed refunds update order financial totals (and NEVER auto-restock inventory!)
  if (input.nextStatus === 'completed') {
    const tx = payments.transactions.find(t => t.id === refund.transactionId);
    if (tx)
      addEvent(
        tx,
        'refund-confirmed',
        `Refund ${refund.reference} completed`,
        `TZS ${refund.amount.toLocaleString('en-TZ')}`,
      );
    syncOrderPayment(orders, payments, refund.orderId, now);
    const order = orders.orders.find(o => o.id === refund.orderId);
    if (order) {
      order.refundReviewRequired = false;
      order.timeline.unshift({
        id: randomUUID(),
        at: now,
        type: 'refund-completed',
        title: `Refund completed (${refund.reference})`,
        detail: `TZS ${refund.amount.toLocaleString('en-TZ')} refunded (inventory unchanged).`,
        actor: 'Local development',
        customerVisible: true,
      });
    }
  }

  return { payments, orders };
}

export function updatePaymentSettings(
  current: PaymentsState,
  settings: PaymentSettings,
): PaymentsState {
  const next = structuredClone(current);
  next.settings = structuredClone(settings);
  return next;
}

export function exportTransactionsCsv(txs: readonly PaymentTransaction[]): string {
  const esc = (v: string | number | null) => {
    const s = v === null ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const headers = [
    'Reference',
    'Order',
    'Customer',
    'Method',
    'Provider',
    'Amount (TZS)',
    'Status',
    'Reconciliation',
    'Provider Ref',
    'Created',
  ];
  return [
    headers.join(','),
    ...txs.map(t =>
      [
        t.reference,
        t.orderReference,
        t.customerName,
        t.method,
        t.provider,
        t.amount,
        t.status,
        t.reconciliationStatus,
        t.providerReference,
        t.createdAt,
      ]
        .map(esc)
        .join(','),
    ),
  ].join('\r\n');
}

export function exportRefundsCsv(refunds: readonly RefundRecord[]): string {
  const esc = (v: string | number) =>
    /[",\r\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v);
  const headers = [
    'Refund Ref',
    'Order',
    'Customer',
    'Original Tx',
    'Amount (TZS)',
    'Reason',
    'Status',
    'Requested',
    'Completed',
  ];
  return [
    headers.join(','),
    ...refunds.map(r =>
      [
        r.reference,
        r.orderReference,
        r.customerName,
        r.transactionReference,
        r.amount,
        r.reason,
        r.status,
        r.createdAt,
        r.completedAt ?? '',
      ]
        .map(esc)
        .join(','),
    ),
  ].join('\r\n');
}
