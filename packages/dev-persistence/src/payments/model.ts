import type { AdminOrder } from '../orders/model.ts';

export const paymentMethods = [
  ['m-pesa', 'M-Pesa'],
  ['airtel', 'Airtel Money'],
  ['mixx', 'Mixx by Yas'],
  ['halo', 'HaloPesa'],
  ['card', 'Bank card (Visa / Mastercard)'],
  ['bank-transfer', 'Bank transfer'],
  ['cod', 'Cash on delivery'],
  ['cash-manual', 'Cash (manual order)'],
] as const;
export type PaymentMethodId = (typeof paymentMethods)[number][0];

export const paymentProviders = [
  ['manual', 'Manual development record'],
  ['selcom', 'Selcom (adapter ready)'],
  ['snippe', 'Snippe (adapter ready)'],
  ['azampay', 'AzamPay (adapter ready)'],
] as const;
export type PaymentProviderId = (typeof paymentProviders)[number][0];

export const paymentAttemptStatuses = [
  ['created', 'Created'],
  ['pending', 'Pending'],
  ['requires-action', 'Requires customer action'],
  ['successful', 'Successful'],
  ['failed', 'Failed'],
  ['expired', 'Expired'],
  ['cancelled', 'Cancelled'],
  ['under-review', 'Under review'],
] as const;
export type PaymentAttemptStatus = (typeof paymentAttemptStatuses)[number][0];

export const reconciliationStatuses = [
  ['unreconciled', 'Unreconciled'],
  ['matched', 'Matched'],
  ['discrepancy', 'Discrepancy'],
  ['duplicate', 'Duplicate reference'],
  ['reviewed', 'Reviewed'],
] as const;
export type ReconciliationStatus = (typeof reconciliationStatuses)[number][0];

export const refundStatuses = [
  ['requested', 'Requested'],
  ['under-review', 'Under review'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['processing', 'Processing'],
  ['completed', 'Completed'],
  ['failed', 'Failed'],
  ['cancelled', 'Cancelled'],
] as const;
export type RefundStatus = (typeof refundStatuses)[number][0];

export const refundReasons = [
  ['order-cancelled', 'Order cancelled'],
  ['incorrect-item', 'Incorrect item'],
  ['incorrect-personalization', 'Incorrect personalization'],
  ['damaged-product', 'Damaged product'],
  ['product-defect', 'Product defect'],
  ['returned-merchandise', 'Returned merchandise'],
  ['duplicate-payment', 'Duplicate payment'],
  ['overpayment', 'Overpayment'],
  ['other', 'Other'],
] as const;
export type RefundReason = (typeof refundReasons)[number][0];

export type RefundType = 'full' | 'partial' | 'item' | 'delivery';

export type PaymentEvent = {
  id: string;
  at: string;
  type: string;
  title: string;
  detail: string;
  actor: string;
};

export type PaymentTransaction = {
  id: string;
  reference: string;
  orderId: string;
  orderReference: string;
  customerName: string;
  method: PaymentMethodId;
  provider: PaymentProviderId;
  source: 'online' | 'manual';
  amount: number;
  currency: 'TZS';
  providerFee: number | null;
  netSettlement: number | null;
  status: PaymentAttemptStatus;
  reconciliationStatus: ReconciliationStatus;
  reconciliationReference: string;
  providerReference: string;
  attemptId: string;
  failureReason: string;
  overpaymentFlag: boolean;
  duplicateFlag: boolean;
  notes: string;
  events: PaymentEvent[];
  createdAt: string;
  confirmedAt: string | null;
  updatedAt: string;
};

export type RefundRecord = {
  id: string;
  reference: string;
  orderId: string;
  orderReference: string;
  customerName: string;
  transactionId: string;
  transactionReference: string;
  returnRequestId: string;
  type: RefundType;
  amount: number;
  currency: 'TZS';
  reason: RefundReason;
  status: RefundStatus;
  method: PaymentMethodId;
  externalRef: string;
  notes: string;
  events: PaymentEvent[];
  createdAt: string;
  completedAt: string | null;
  updatedAt: string;
};

export type StatementImportRow = {
  line: number;
  providerReference: string;
  orderReference: string;
  amount: number;
  date: string;
  matchedTransactionId?: string;
  status: 'matched' | 'discrepancy' | 'unmatched' | 'duplicate' | 'invalid';
  difference: number;
  message: string;
};

export type StatementImport = {
  id: string;
  reference: string;
  provider: PaymentProviderId;
  importedAt: string;
  totalRows: number;
  matchedCount: number;
  discrepancyCount: number;
  unmatchedCount: number;
  rows: StatementImportRow[];
};

export type PaymentMethodConfig = {
  id: PaymentMethodId;
  displayName: string;
  enabled: boolean;
  minAmount: number | null;
  maxAmount: number | null;
  instructions: string;
  timeoutMinutes: number;
};

export type ProviderConfigMeta = {
  id: Exclude<PaymentProviderId, 'manual'>;
  name: string;
  environment: 'sandbox' | 'production';
  configured: boolean;
  supportedMethods: PaymentMethodId[];
  lastCheckedAt: string | null;
};

export type CodSettings = {
  enabled: boolean;
  eligibleZoneIds: string[];
  maxOrderValue: number | null;
  allowPersonalized: boolean;
  additionalFee: number;
  instructions: string;
};

export type PaymentSettings = {
  methods: PaymentMethodConfig[];
  providers: ProviderConfigMeta[];
  cod: CodSettings;
  bankTransferInstructions: string;
};

export type PaymentsState = {
  revision: number;
  sequence: number;
  transactions: PaymentTransaction[];
  refunds: RefundRecord[];
  statementImports: StatementImport[];
  settings: PaymentSettings;
  processedKeys: string[];
};

/** Provider-independent server-only gateway boundary for Selcom, Snippe, AzamPay, etc. */
export interface PaymentGatewayAdapter {
  readonly providerId: PaymentProviderId;
  initiatePayment(input: {
    orderId: string;
    amount: number;
    currency: 'TZS';
    method: PaymentMethodId;
    idempotencyKey: string;
  }): Promise<{ providerReference: string; status: PaymentAttemptStatus }>;
  getPaymentStatus(
    providerReference: string,
  ): Promise<{ status: PaymentAttemptStatus; confirmedAt?: string; failureReason?: string }>;
  verifyWebhookEvent(input: {
    rawBody: string;
    headers: Record<string, string | undefined>;
  }): Promise<{
    verified: boolean;
    eventId?: string;
    providerReference?: string;
    amount?: number;
    currency?: string;
  }>;
  requestRefund(input: {
    providerReference: string;
    amount: number;
    idempotencyKey: string;
  }): Promise<{ refundReference: string; status: RefundStatus }>;
}

export function initialPaymentsState(): PaymentsState {
  return {
    revision: 0,
    sequence: 1000,
    transactions: [],
    refunds: [],
    statementImports: [],
    settings: {
      methods: [
        {
          id: 'm-pesa',
          displayName: 'M-Pesa',
          enabled: true,
          minAmount: 1000,
          maxAmount: 5_000_000,
          instructions: 'Authorize the M-Pesa prompt on your phone. Never share your PIN.',
          timeoutMinutes: 10,
        },
        {
          id: 'airtel',
          displayName: 'Airtel Money',
          enabled: true,
          minAmount: 1000,
          maxAmount: 5_000_000,
          instructions: 'Confirm the Airtel Money payment request on your handset.',
          timeoutMinutes: 10,
        },
        {
          id: 'mixx',
          displayName: 'Mixx by Yas',
          enabled: true,
          minAmount: 1000,
          maxAmount: 5_000_000,
          instructions: 'Approve the Mixx by Yas push notification on your phone.',
          timeoutMinutes: 10,
        },
        {
          id: 'halo',
          displayName: 'HaloPesa',
          enabled: true,
          minAmount: 1000,
          maxAmount: 5_000_000,
          instructions: 'Confirm the HaloPesa payment prompt on your mobile.',
          timeoutMinutes: 10,
        },
        {
          id: 'card',
          displayName: 'Bank card (Visa / Mastercard)',
          enabled: true,
          minAmount: 1000,
          maxAmount: null,
          instructions:
            'Simulated card checkout active in sandbox mode; connect provider-hosted checkout in production.',
          timeoutMinutes: 15,
        },
        {
          id: 'bank-transfer',
          displayName: 'Bank transfer',
          enabled: false,
          minAmount: null,
          maxAmount: null,
          instructions: '',
          timeoutMinutes: 1440,
        },
        {
          id: 'cod',
          displayName: 'Cash on delivery',
          enabled: false,
          minAmount: null,
          maxAmount: null,
          instructions: 'Pay on delivery where eligible.',
          timeoutMinutes: 0,
        },
        {
          id: 'cash-manual',
          displayName: 'Cash (manual order)',
          enabled: true,
          minAmount: null,
          maxAmount: null,
          instructions: 'Recorded by staff for walk-in orders.',
          timeoutMinutes: 0,
        },
      ],
      providers: [
        {
          id: 'selcom',
          name: 'Selcom',
          environment: 'sandbox',
          configured: false,
          supportedMethods: [],
          lastCheckedAt: null,
        },
        {
          id: 'snippe',
          name: 'Snippe',
          environment: 'sandbox',
          configured: false,
          supportedMethods: [],
          lastCheckedAt: null,
        },
        {
          id: 'azampay',
          name: 'AzamPay',
          environment: 'sandbox',
          configured: false,
          supportedMethods: [],
          lastCheckedAt: null,
        },
      ],
      cod: {
        enabled: false,
        eligibleZoneIds: [],
        maxOrderValue: null,
        allowPersonalized: false,
        additionalFee: 0,
        instructions: '',
      },
      bankTransferInstructions: '',
    },
    processedKeys: [],
  };
}

export function refundableBalance(tx: PaymentTransaction, refunds: readonly RefundRecord[]) {
  if (tx.status !== 'successful') return { completed: 0, pending: 0, remaining: 0 };
  const mine = refunds.filter(r => r.transactionId === tx.id);
  const completed = mine.filter(r => r.status === 'completed').reduce((s, r) => s + r.amount, 0);
  const pending = mine
    .filter(r => ['requested', 'under-review', 'approved', 'processing'].includes(r.status))
    .reduce((s, r) => s + r.amount, 0);
  return { completed, pending, remaining: Math.max(0, tx.amount - completed - pending) };
}

export function orderPaymentBalance(
  order: AdminOrder,
  transactions: readonly PaymentTransaction[],
  refunds: readonly RefundRecord[],
) {
  const orderTxs = transactions.filter(t => t.orderId === order.id);
  const successful = orderTxs
    .filter(t => t.status === 'successful')
    .reduce((s, t) => s + t.amount, 0);
  const collected = Math.max(order.amountPaid, successful);
  const completedRefunds = refunds
    .filter(r => r.orderId === order.id && r.status === 'completed')
    .reduce((s, r) => s + r.amount, 0);
  const refunded = Math.max(order.amountRefunded, completedRefunds);
  const outstanding = Math.max(0, order.total - collected);
  const overpayment = Math.max(0, collected - order.total);
  return {
    collected,
    refunded,
    netCollected: Math.max(0, collected - refunded),
    outstanding,
    overpayment,
  };
}

export function summarizePayments(state: PaymentsState, from?: string, to?: string) {
  const inRange = state.transactions.filter(
    t => (!from || t.createdAt.slice(0, 10) >= from) && (!to || t.createdAt.slice(0, 10) <= to),
  );
  const refInRange = state.refunds.filter(
    r => (!from || r.createdAt.slice(0, 10) >= from) && (!to || r.createdAt.slice(0, 10) <= to),
  );
  const grossSuccessful = inRange
    .filter(t => t.status === 'successful')
    .reduce((s, t) => s + t.amount, 0);
  const pendingAmount = inRange
    .filter(t => ['created', 'pending', 'requires-action', 'under-review'].includes(t.status))
    .reduce((s, t) => s + t.amount, 0);
  const failedCount = inRange.filter(t => t.status === 'failed' || t.status === 'expired').length;
  const recordedRefunds = refInRange
    .filter(r => r.status === 'completed')
    .reduce((s, r) => s + r.amount, 0);
  return {
    totalCount: inRange.length,
    grossSuccessful,
    pendingAmount,
    failedCount,
    recordedRefunds,
    netCollected: Math.max(0, grossSuccessful - recordedRefunds),
    reviewCount: inRange.filter(
      t =>
        t.status === 'under-review' ||
        t.overpaymentFlag ||
        t.duplicateFlag ||
        t.reconciliationStatus === 'discrepancy',
    ).length,
  };
}

export function summarizeRefunds(state: PaymentsState) {
  return {
    pending: state.refunds.filter(r => r.status === 'requested' || r.status === 'under-review')
      .length,
    approved: state.refunds.filter(r => r.status === 'approved').length,
    processing: state.refunds.filter(r => r.status === 'processing').length,
    completed: state.refunds.filter(r => r.status === 'completed').length,
    failed: state.refunds.filter(r => r.status === 'failed').length,
    totalRefunded: state.refunds
      .filter(r => r.status === 'completed')
      .reduce((s, r) => s + r.amount, 0),
  };
}

export function summarizeReconciliation(state: PaymentsState) {
  return {
    matched: state.transactions.filter(
      t => t.reconciliationStatus === 'matched' || t.reconciliationStatus === 'reviewed',
    ).length,
    unmatched: state.transactions.filter(t => t.reconciliationStatus === 'unreconciled').length,
    discrepancies: state.transactions.filter(t => t.reconciliationStatus === 'discrepancy').length,
    duplicates: state.transactions.filter(
      t => t.duplicateFlag || t.reconciliationStatus === 'duplicate',
    ).length,
    needsReview: state.transactions.filter(
      t =>
        t.overpaymentFlag ||
        t.duplicateFlag ||
        t.reconciliationStatus === 'discrepancy' ||
        t.status === 'under-review',
    ).length,
  };
}
