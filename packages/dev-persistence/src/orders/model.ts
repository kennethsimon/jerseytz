export const orderStatuses = [
  ['open', 'Open'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled'],
  ['archived', 'Archived'],
] as const;
export type AdminOrderStatus = (typeof orderStatuses)[number][0];

export const paymentStatuses = [
  ['pending', 'Pending'],
  ['under-review', 'Under review'],
  ['paid', 'Paid'],
  ['partially-refunded', 'Partially refunded'],
  ['refunded', 'Refunded'],
  ['failed', 'Failed'],
] as const;
export type AdminPaymentStatus = (typeof paymentStatuses)[number][0];

export const fulfillmentStatuses = [
  ['unfulfilled', 'Unfulfilled'],
  ['processing', 'Processing'],
  ['partially-fulfilled', 'Partially fulfilled'],
  ['ready-to-dispatch', 'Ready to dispatch'],
  ['dispatched', 'Dispatched'],
  ['delivered', 'Delivered'],
  ['returned', 'Returned'],
] as const;
export type AdminFulfillmentStatus = (typeof fulfillmentStatuses)[number][0];

export const personalizationStatuses = [
  ['not-required', 'Not required'],
  ['pending', 'Pending'],
  ['in-progress', 'In progress'],
  ['quality-check', 'Quality check'],
  ['completed', 'Completed'],
  ['rework-required', 'Rework required'],
  ['cancelled', 'Cancelled'],
] as const;
export type PersonalizationStatus = (typeof personalizationStatuses)[number][0];

export const orderSources = [
  ['online', 'Online storefront'],
  ['whatsapp', 'WhatsApp'],
  ['instagram', 'Instagram'],
  ['walk-in', 'Walk-in'],
  ['manual', 'Manual order'],
  ['other', 'Other'],
] as const;
export type OrderSource = (typeof orderSources)[number][0];

export const cancellationReasons = [
  ['customer-request', 'Customer request'],
  ['payment-incomplete', 'Payment not completed'],
  ['product-unavailable', 'Product unavailable'],
  ['duplicate-order', 'Duplicate order'],
  ['fulfillment-issue', 'Fulfillment issue'],
  ['other', 'Other'],
] as const;
export type CancellationReason = (typeof cancellationReasons)[number][0];

export const returnStatuses = [
  ['requested', 'Requested'],
  ['under-review', 'Under review'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['awaiting-item', 'Awaiting item'],
  ['received', 'Received'],
  ['inspected', 'Inspected'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled'],
] as const;
export type ReturnStatus = (typeof returnStatuses)[number][0];

export const returnReasons = [
  ['wrong-size', 'Wrong size'],
  ['defective', 'Defective jersey'],
  ['personalization-error', 'Incorrect personalization'],
  ['wrong-item', 'Wrong item sent'],
  ['changed-mind', 'Customer changed mind'],
  ['other', 'Other'],
] as const;
export type ReturnReason = (typeof returnReasons)[number][0];

export type RestockDecision = 'pending' | 'restock' | 'unavailable' | 'damaged' | 'none';

export type OrderCustomer = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  isGuest: boolean;
  accountId?: string;
};

export type OrderAddress = {
  method: string;
  region: string;
  district: string;
  ward: string;
  street: string;
  building: string;
  landmark: string;
  instructions: string;
  deliveryFee: number;
};

export type OrderPersonalizationSnapshot = {
  name: string;
  number: string;
  fee: number;
  instructions: string;
};

export type OrderItemSnapshot = {
  productId: string;
  productName: string;
  slug: string;
  image: string;
  teamName: string;
  season: string;
  edition: string;
  variantId: string;
  size: string;
  sku: string;
  unitPrice: number;
  unitCost?: number | null;
  priceAdjustment: number;
  priceAdjustmentReason: string;
  personalization?: OrderPersonalizationSnapshot;
};

export type AdminOrderItem = {
  id: string;
  snapshot: OrderItemSnapshot;
  quantity: number;
  reservedQuantity: number;
  pickedQuantity: number;
  fulfilledQuantity: number;
  returnedQuantity: number;
  locationId: string;
};

export type OrderPaymentRecord = {
  id: string;
  kind: 'manual-dev' | 'provider';
  method: string;
  amount: number;
  reference: string;
  notes: string;
  recordedAt: string;
  recordedBy: string;
};

export type OrderTimelineEvent = {
  id: string;
  at: string;
  type: string;
  title: string;
  detail: string;
  actor: string;
  customerVisible: boolean;
};

export type OrderNote = {
  id: string;
  at: string;
  author: string;
  text: string;
};

export type PackingChecklist = {
  correctJersey: boolean;
  correctSize: boolean;
  correctQuantity: boolean;
  personalizationVerified: boolean;
  conditionChecked: boolean;
  packagingCompleted: boolean;
};

export type FulfillmentRecord = {
  id: string;
  reference: string;
  dispatchedAt: string;
  deliveredAt: string | null;
  deliveryMethod: string;
  provider: string;
  trackingReference: string;
  notes: string;
  items: {
    orderItemId: string;
    sku: string;
    productName: string;
    size: string;
    quantity: number;
  }[];
};

export type QualityChecklist = {
  correctJersey: boolean;
  correctSize: boolean;
  correctSpelling: boolean;
  correctNumber: boolean;
  correctPlacement: boolean;
  printQualityOk: boolean;
  jerseyConditionOk: boolean;
};

export type PersonalizationJob = {
  id: string;
  reference: string;
  orderId: string;
  orderReference: string;
  orderItemId: string;
  productId: string;
  productName: string;
  image: string;
  teamName: string;
  season: string;
  edition: string;
  variantId: string;
  size: string;
  sku: string;
  customName: string;
  customNumber: string;
  fee: number;
  instructions: string;
  quantity: number;
  locationId: string;
  status: Exclude<PersonalizationStatus, 'not-required'>;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  printingMethod: string;
  notes: string;
  reworkReason: string;
  checklist: QualityChecklist;
  damageIncidents: { id: string; at: string; quantity: number; note: string }[];
};

export type ReturnItem = {
  orderItemId: string;
  productName: string;
  size: string;
  sku: string;
  variantId: string;
  locationId: string;
  quantity: number;
  unitRefund: number;
  personalized: boolean;
  received: boolean;
  condition: string;
  restockDecision: RestockDecision;
  inspectionNotes: string;
  inventoryApplied: boolean;
};

export type ReturnRequest = {
  id: string;
  reference: string;
  orderId: string;
  orderReference: string;
  customerName: string;
  status: ReturnStatus;
  reason: ReturnReason;
  explanation: string;
  internalNotes: string;
  requestedAt: string;
  completedAt: string | null;
  refundRequired: boolean;
  refundAmount: number;
  items: ReturnItem[];
};

export type DraftOrderItem = {
  id: string;
  productId: string;
  variantId: string;
  locationId: string;
  quantity: number;
  priceAdjustment: number;
  priceAdjustmentReason: string;
  personalization?: { name: string; number: string };
};

export type DraftOrder = {
  id: string;
  reference: string;
  source: OrderSource;
  customer: OrderCustomer;
  address: OrderAddress;
  items: DraftOrderItem[];
  discountTotal: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type AdminOrder = {
  id: string;
  reference: string;
  trackingToken: string;
  source: OrderSource;
  status: AdminOrderStatus;
  paymentStatus: AdminPaymentStatus;
  fulfillmentStatus: AdminFulfillmentStatus;
  personalizationStatus: PersonalizationStatus;
  customer: OrderCustomer;
  address: OrderAddress;
  items: AdminOrderItem[];
  payments: OrderPaymentRecord[];
  amountPaid: number;
  amountRefunded: number;
  merchandiseSubtotal: number;
  personalizationTotal: number;
  discountTotal: number;
  deliveryFee: number;
  taxTotal?: number;
  taxSnapshot?: {
    ruleName: string | null;
    ratePct: number;
    inclusive: boolean;
    amount: number;
  } | null;
  total: number;
  appliedDiscounts?: {
    discountId: string;
    code: string;
    title: string;
    method: string;
    type: string;
    merchandiseDiscount: number;
    deliveryDiscount: number;
    eligibleLineIds: string[];
    summary: string;
  }[];
  packingChecklist: PackingChecklist;
  fulfillments: FulfillmentRecord[];
  notes: OrderNote[];
  timeline: OrderTimelineEvent[];
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  cancellationReason: CancellationReason | null;
  refundReviewRequired: boolean;
};

export type OrdersState = {
  revision: number;
  sequence: number;
  orders: AdminOrder[];
  drafts: DraftOrder[];
  jobs: PersonalizationJob[];
  returns: ReturnRequest[];
  processedKeys: string[];
};

export const emptyPackingChecklist: PackingChecklist = {
  correctJersey: false,
  correctSize: false,
  correctQuantity: false,
  personalizationVerified: false,
  conditionChecked: false,
  packagingCompleted: false,
};

export const emptyQualityChecklist: QualityChecklist = {
  correctJersey: false,
  correctSize: false,
  correctSpelling: false,
  correctNumber: false,
  correctPlacement: false,
  printQualityOk: false,
  jerseyConditionOk: false,
};

export function initialOrdersState(): OrdersState {
  return {
    revision: 0,
    sequence: 1000,
    orders: [],
    drafts: [],
    jobs: [],
    returns: [],
    processedKeys: [],
  };
}

export function customerFullName(customer: Pick<OrderCustomer, 'firstName' | 'lastName'>): string {
  return `${customer.firstName} ${customer.lastName}`.trim() || 'Guest customer';
}

export function lineEffectiveUnitPrice(
  snapshot: Pick<OrderItemSnapshot, 'unitPrice' | 'priceAdjustment'>,
): number {
  return Math.max(0, snapshot.unitPrice + snapshot.priceAdjustment);
}

export function computeOrderTotals(
  items: readonly {
    snapshot: Pick<OrderItemSnapshot, 'unitPrice' | 'priceAdjustment' | 'personalization'>;
    quantity: number;
  }[],
  discountTotal: number,
  deliveryFee: number,
) {
  let merchandiseSubtotal = 0;
  let personalizationTotal = 0;
  for (const item of items) {
    merchandiseSubtotal += lineEffectiveUnitPrice(item.snapshot) * item.quantity;
    personalizationTotal += (item.snapshot.personalization?.fee ?? 0) * item.quantity;
  }
  const gross = merchandiseSubtotal + personalizationTotal;
  const clampedDiscount = Math.min(gross, Math.max(0, discountTotal));
  const total = gross - clampedDiscount + Math.max(0, deliveryFee);
  return {
    merchandiseSubtotal,
    personalizationTotal,
    discountTotal: clampedDiscount,
    deliveryFee: Math.max(0, deliveryFee),
    total,
  };
}

export function deriveOrderPersonalizationStatus(
  jobs: readonly PersonalizationJob[],
): PersonalizationStatus {
  if (!jobs.length) return 'not-required';
  if (jobs.every(j => j.status === 'cancelled')) return 'cancelled';
  const active = jobs.filter(j => j.status !== 'cancelled');
  if (active.some(j => j.status === 'rework-required')) return 'rework-required';
  if (active.every(j => j.status === 'completed')) return 'completed';
  if (active.some(j => j.status === 'quality-check')) return 'quality-check';
  if (active.some(j => j.status === 'in-progress')) return 'in-progress';
  return 'pending';
}

export function summarizeOrders(state: OrdersState) {
  const active = state.orders.filter(o => o.status !== 'archived');
  return {
    total: active.length,
    awaitingPayment: active.filter(
      o =>
        o.status === 'open' &&
        (o.paymentStatus === 'pending' || o.paymentStatus === 'under-review'),
    ).length,
    awaitingProcessing: active.filter(
      o => o.status === 'open' && o.fulfillmentStatus === 'unfulfilled',
    ).length,
    personalizationPending: active.filter(
      o =>
        o.status === 'open' &&
        ['pending', 'in-progress', 'quality-check', 'rework-required'].includes(
          o.personalizationStatus,
        ),
    ).length,
    readyToDispatch: active.filter(
      o => o.status === 'open' && o.fulfillmentStatus === 'ready-to-dispatch',
    ).length,
    outForDelivery: active.filter(o => o.status === 'open' && o.fulfillmentStatus === 'dispatched')
      .length,
    completed: active.filter(o => o.status === 'completed').length,
    cancelled: active.filter(o => o.status === 'cancelled').length,
  };
}

export function summarizePersonalization(jobs: readonly PersonalizationJob[]) {
  const today = new Date().toISOString().slice(0, 10);
  return {
    pending: jobs.filter(j => j.status === 'pending').length,
    inProgress: jobs.filter(j => j.status === 'in-progress').length,
    qualityCheck: jobs.filter(j => j.status === 'quality-check').length,
    completedToday: jobs.filter(
      j => j.status === 'completed' && j.completedAt?.slice(0, 10) === today,
    ).length,
    reworkRequired: jobs.filter(j => j.status === 'rework-required').length,
  };
}

export function summarizeFulfillment(state: OrdersState) {
  const open = state.orders.filter(
    o => o.status === 'open' || o.fulfillmentStatus === 'dispatched',
  );
  return {
    awaitingProcessing: open.filter(o => o.fulfillmentStatus === 'unfulfilled').length,
    pickingInProgress: open.filter(
      o =>
        o.fulfillmentStatus === 'processing' &&
        o.items.some(i => i.pickedQuantity > 0 && i.pickedQuantity < i.quantity),
    ).length,
    awaitingPersonalization: open.filter(o =>
      ['pending', 'in-progress', 'quality-check', 'rework-required'].includes(
        o.personalizationStatus,
      ),
    ).length,
    readyToPack: open.filter(
      o =>
        (o.fulfillmentStatus === 'processing' || o.fulfillmentStatus === 'partially-fulfilled') &&
        !['pending', 'in-progress', 'quality-check', 'rework-required'].includes(
          o.personalizationStatus,
        ),
    ).length,
    readyToDispatch: open.filter(o => o.fulfillmentStatus === 'ready-to-dispatch').length,
    dispatched: open.filter(o => o.fulfillmentStatus === 'dispatched').length,
  };
}
