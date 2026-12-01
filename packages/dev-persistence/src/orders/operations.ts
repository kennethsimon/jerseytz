import { randomBytes, randomUUID } from 'node:crypto';
import type { Catalogue } from '../catalogue/model.ts';
import {
  availableUnits,
  balanceAt,
  variantInventoryRow,
  type InventoryBalance,
  type InventoryMovement,
  type InventoryState,
} from '../inventory/model.ts';
import {
  computeOrderTotals,
  customerFullName,
  deriveOrderPersonalizationStatus,
  emptyPackingChecklist,
  emptyQualityChecklist,
  lineEffectiveUnitPrice,
  type AdminOrder,
  type AdminOrderItem,
  type CancellationReason,
  type DraftOrder,
  type DraftOrderItem,
  type OrderAddress,
  type OrderCustomer,
  type OrderSource,
  type OrdersState,
  type PackingChecklist,
  type PersonalizationJob,
  type QualityChecklist,
  type RestockDecision,
  type ReturnReason,
  type ReturnRequest,
  type ReturnStatus,
} from './model.ts';

export class OrderError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const natural = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000;

function nextSeq(state: OrdersState, prefix: string): string {
  state.sequence += 1;
  return `${prefix}-${state.sequence}`;
}

function recordKey(state: OrdersState, key?: string): boolean {
  if (!key) return false;
  if (state.processedKeys.includes(key)) return true;
  state.processedKeys = [key, ...state.processedKeys].slice(0, 250);
  return false;
}

function appendTimeline(
  order: AdminOrder,
  type: string,
  title: string,
  detail: string,
  customerVisible = false,
  actor = 'Local development',
) {
  order.timeline.unshift({
    id: randomUUID(),
    at: new Date().toISOString(),
    type,
    title,
    detail,
    actor,
    customerVisible,
  });
}

function upsertBalance(inv: InventoryState, next: InventoryBalance) {
  const idx = inv.balances.findIndex(
    b => b.variantId === next.variantId && b.locationId === next.locationId,
  );
  if (idx >= 0) inv.balances[idx] = next;
  else inv.balances.push(next);
}

function pushMovement(inv: InventoryState, movement: Omit<InventoryMovement, 'id' | 'reference'>) {
  inv.sequence += 1;
  inv.movements.unshift({
    ...movement,
    id: randomUUID(),
    reference: `MOV-${inv.sequence}`,
  });
}

function resolveSnapshot(
  catalogue: Catalogue,
  inv: InventoryState,
  item: DraftOrderItem,
  validateStock: boolean,
): AdminOrderItem {
  if (!natural(item.quantity) || item.quantity < 1)
    throw new OrderError('Item quantity must be a positive whole number.');
  const product = catalogue.products.find(p => p.id === item.productId);
  if (!product) throw new OrderError('One of the selected products no longer exists.');
  const variant = product.variants.find(v => v.id === item.variantId);
  if (!variant || !variant.active)
    throw new OrderError(`Variant for ${product.name} is unavailable.`);
  const location = inv.locations.find(l => l.id === item.locationId && l.active);
  if (!location) throw new OrderError('Select an active inventory location for each item.');

  if (validateStock) {
    const row = variantInventoryRow(catalogue, inv, product, variant, location.id);
    if (
      row.tracked &&
      row.verified &&
      row.config.policy !== 'allow-backorder' &&
      item.quantity > row.available
    ) {
      throw new OrderError(
        `Insufficient stock for ${product.name} (${variant.size}, ${variant.sku}) at ${location.name}: ${row.available} available.`,
      );
    }
  }

  let personalization;
  if (
    item.personalization &&
    (item.personalization.name.trim() || item.personalization.number.trim())
  ) {
    if (!product.personalization.enabled) {
      throw new OrderError(`Personalization is not enabled for ${product.name}.`);
    }
    const name = product.personalization.allowName ? item.personalization.name.trim() : '';
    const number = product.personalization.allowNumber ? item.personalization.number.trim() : '';
    if (product.personalization.allowName && name.length > product.personalization.maxNameLength) {
      throw new OrderError(
        `Personalization name for ${product.name} exceeds ${product.personalization.maxNameLength} characters.`,
      );
    }
    if (product.personalization.allowNumber && number) {
      const n = Number(number);
      if (
        !/^\d+$/.test(number) ||
        n < product.personalization.minNumber ||
        n > product.personalization.maxNumber
      ) {
        throw new OrderError(
          `Personalization number for ${product.name} must be between ${product.personalization.minNumber} and ${product.personalization.maxNumber}.`,
        );
      }
    }
    personalization = {
      name,
      number,
      fee: product.personalization.fee,
      instructions: product.personalization.instructions,
    };
  }

  const teamName = catalogue.teams.find(t => t.id === product.teamId)?.name ?? '';
  const basePrice = variant.price ?? product.price;
  const priceAdjustment = Number.isSafeInteger(item.priceAdjustment) ? item.priceAdjustment : 0;
  if (basePrice + priceAdjustment < 0)
    throw new OrderError('Adjusted unit price cannot be negative.');
  if (priceAdjustment !== 0 && !item.priceAdjustmentReason.trim()) {
    throw new OrderError(`Provide a reason for the price adjustment on ${product.name}.`);
  }

  return {
    id: randomUUID(),
    snapshot: {
      productId: product.id,
      productName: product.name,
      slug: product.slug,
      image: product.media[0]?.key ?? '',
      teamName,
      season: product.season,
      edition: product.edition,
      variantId: variant.id,
      size: variant.size,
      sku: variant.sku,
      unitPrice: basePrice,
      unitCost: product.cost ?? null,
      priceAdjustment,
      priceAdjustmentReason: item.priceAdjustmentReason.trim().slice(0, 200),
      ...(personalization ? { personalization } : {}),
    },
    quantity: item.quantity,
    reservedQuantity: 0,
    pickedQuantity: 0,
    fulfilledQuantity: 0,
    returnedQuantity: 0,
    locationId: location.id,
  };
}

function validateCustomer(customer: OrderCustomer) {
  if (!customer.firstName.trim() || !customer.lastName.trim()) {
    throw new OrderError('Enter the customer first and last name.');
  }
  const compact = customer.phone.trim().replace(/[\s().-]/g, '');
  const local = compact.replace(/^(?:\+255|000255|00255|255|0)(?=\d{9}$)/, '');
  if (!/^(?:[67]\d{8}|2[2-8]\d{7})$/.test(local)) {
    throw new OrderError('Enter a valid Tanzanian phone number (e.g. 0712 345 678).');
  }
  if (customer.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())) {
    throw new OrderError('Enter a valid email address or leave it blank.');
  }
}

export type CreateDraftInput = {
  id?: string;
  source: OrderSource;
  customer: OrderCustomer;
  address: OrderAddress;
  items: DraftOrderItem[];
  discountTotal: number;
  notes: string;
};

export function saveDraft(
  current: OrdersState,
  input: CreateDraftInput,
): { state: OrdersState; draft: DraftOrder } {
  if (!input.items.length) throw new OrderError('Add at least one jersey to save a draft.');
  if (!natural(input.discountTotal) || !natural(input.address.deliveryFee)) {
    throw new OrderError('Discount and delivery fee must be non-negative whole TZS amounts.');
  }
  const state = structuredClone(current);
  const now = new Date().toISOString();
  const idx = input.id ? state.drafts.findIndex(d => d.id === input.id) : -1;
  const draft: DraftOrder =
    idx >= 0
      ? {
          ...state.drafts[idx],
          source: input.source,
          customer: input.customer,
          address: input.address,
          items: input.items,
          discountTotal: input.discountTotal,
          notes: input.notes.trim().slice(0, 1000),
          updatedAt: now,
        }
      : {
          id: randomUUID(),
          reference: nextSeq(state, 'DRF'),
          source: input.source,
          customer: input.customer,
          address: input.address,
          items: input.items,
          discountTotal: input.discountTotal,
          notes: input.notes.trim().slice(0, 1000),
          createdAt: now,
          updatedAt: now,
        };

  if (idx >= 0) state.drafts[idx] = draft;
  else state.drafts.unshift(draft);
  return { state, draft };
}

export function duplicateDraft(
  current: OrdersState,
  draftId: string,
): { state: OrdersState; draft: DraftOrder } {
  const state = structuredClone(current);
  const source = state.drafts.find(d => d.id === draftId);
  if (!source) throw new OrderError('Draft order not found.', 404);
  const now = new Date().toISOString();
  const copy: DraftOrder = {
    ...structuredClone(source),
    id: randomUUID(),
    reference: nextSeq(state, 'DRF'),
    createdAt: now,
    updatedAt: now,
  };
  state.drafts.unshift(copy);
  return { state, draft: copy };
}

export function deleteDraft(current: OrdersState, draftId: string): OrdersState {
  const state = structuredClone(current);
  state.drafts = state.drafts.filter(d => d.id !== draftId);
  return state;
}

export type CreateOrderInput = {
  idempotencyKey?: string;
  draftId?: string;
  source: OrderSource;
  customer: OrderCustomer;
  address: OrderAddress;
  items: DraftOrderItem[];
  discountTotal: number;
  appliedDiscounts?: AdminOrder['appliedDiscounts'];
  notes?: string;
  payment?: {
    recordNow: boolean;
    method: string;
    reference: string;
    notes?: string;
  };
  reserveImmediately?: boolean;
  referencePrefix?: string;
  taxSnapshot?: {
    ruleName: string | null;
    ratePct: number;
    inclusive: boolean;
    amount: number;
  } | null;
};

function reserveItemInState(
  inv: InventoryState,
  catalogue: Catalogue,
  order: AdminOrder,
  item: AdminOrderItem,
  now: string,
) {
  const needed = item.quantity - item.fulfilledQuantity - item.reservedQuantity;
  if (needed <= 0) return;

  const product = catalogue.products.find(p => p.id === item.snapshot.productId);
  const variant = product?.variants.find(v => v.id === item.snapshot.variantId);
  if (!product || !variant) return;

  const row = variantInventoryRow(catalogue, inv, product, variant, item.locationId);
  if (!row.tracked || !row.verified) return;

  const loc = inv.locations.find(l => l.id === item.locationId);
  if (!loc || !loc.active) throw new OrderError('Inventory location is inactive.');

  const prev = balanceAt(inv, variant.id, item.locationId);
  const prevAvail = availableUnits(prev);
  if (needed > prevAvail && row.config.policy !== 'allow-backorder') {
    throw new OrderError(
      `Insufficient available stock to reserve ${needed} of ${item.snapshot.sku} at ${loc.name} (${prevAvail} available).`,
    );
  }

  const next: InventoryBalance = { ...prev, reserved: prev.reserved + needed, updatedAt: now };
  upsertBalance(inv, next);
  item.reservedQuantity += needed;

  pushMovement(inv, {
    date: now,
    productId: product.id,
    productName: item.snapshot.productName,
    variantId: variant.id,
    size: item.snapshot.size,
    sku: item.snapshot.sku,
    locationId: loc.id,
    locationName: loc.name,
    type: 'reservation-created',
    delta: -needed,
    previousOnHand: prev.onHand,
    newOnHand: next.onHand,
    previousAvailable: prevAvail,
    newAvailable: availableUnits(next),
    performedBy: 'Local development',
    reason: 'other',
    externalRef: order.reference,
    notes: `Reserved for order ${order.reference}`,
  });
}

function releaseItemReservation(
  inv: InventoryState,
  order: AdminOrder,
  item: AdminOrderItem,
  quantityToRelease: number,
  now: string,
  note: string,
) {
  const qty = Math.min(item.reservedQuantity, quantityToRelease);
  if (qty <= 0) return;
  const loc = inv.locations.find(l => l.id === item.locationId);
  const prev = balanceAt(inv, item.snapshot.variantId, item.locationId);
  const prevAvail = availableUnits(prev);
  const next: InventoryBalance = {
    ...prev,
    reserved: Math.max(0, prev.reserved - qty),
    updatedAt: now,
  };
  upsertBalance(inv, next);
  item.reservedQuantity -= qty;

  pushMovement(inv, {
    date: now,
    productId: item.snapshot.productId,
    productName: item.snapshot.productName,
    variantId: item.snapshot.variantId,
    size: item.snapshot.size,
    sku: item.snapshot.sku,
    locationId: item.locationId,
    locationName: loc?.name ?? 'Location',
    type: 'reservation-released',
    delta: qty,
    previousOnHand: prev.onHand,
    newOnHand: next.onHand,
    previousAvailable: prevAvail,
    newAvailable: availableUnits(next),
    performedBy: 'Local development',
    reason: 'other',
    externalRef: order.reference,
    notes: note,
  });
}

function ensurePersonalizationJobs(state: OrdersState, order: AdminOrder, now: string): number {
  let created = 0;
  for (const item of order.items) {
    if (!item.snapshot.personalization) continue;
    if (
      state.jobs.some(
        j => j.orderId === order.id && j.orderItemId === item.id && j.status !== 'cancelled',
      )
    )
      continue;
    const job: PersonalizationJob = {
      id: randomUUID(),
      reference: nextSeq(state, 'PRN'),
      orderId: order.id,
      orderReference: order.reference,
      orderItemId: item.id,
      productId: item.snapshot.productId,
      productName: item.snapshot.productName,
      image: item.snapshot.image,
      teamName: item.snapshot.teamName,
      season: item.snapshot.season,
      edition: item.snapshot.edition,
      variantId: item.snapshot.variantId,
      size: item.snapshot.size,
      sku: item.snapshot.sku,
      customName: item.snapshot.personalization.name,
      customNumber: item.snapshot.personalization.number,
      fee: item.snapshot.personalization.fee,
      instructions: item.snapshot.personalization.instructions,
      quantity: item.quantity,
      locationId: item.locationId,
      status: 'pending',
      createdAt: now,
      startedAt: null,
      completedAt: null,
      printingMethod: '',
      notes: '',
      reworkReason: '',
      checklist: { ...emptyQualityChecklist },
      damageIncidents: [],
    };
    state.jobs.unshift(job);
    created += 1;
  }
  const orderJobs = state.jobs.filter(j => j.orderId === order.id);
  order.personalizationStatus = deriveOrderPersonalizationStatus(orderJobs);
  return created;
}

export function createOrder(
  currentOrders: OrdersState,
  currentInventory: InventoryState,
  catalogue: Catalogue,
  input: CreateOrderInput,
): { orders: OrdersState; inventory: InventoryState; order: AdminOrder } {
  if (!input.items.length) throw new OrderError('Add at least one item to create an order.');
  validateCustomer(input.customer);
  if (!natural(input.discountTotal) || !natural(input.address.deliveryFee)) {
    throw new OrderError('Discount and delivery fee must be non-negative whole TZS amounts.');
  }

  const orders = structuredClone(currentOrders);
  const inventory = structuredClone(currentInventory);
  if (recordKey(orders, input.idempotencyKey)) {
    return { orders: currentOrders, inventory: currentInventory, order: currentOrders.orders[0] };
  }

  const now = new Date().toISOString();
  const resolvedItems = input.items.map(item => resolveSnapshot(catalogue, inventory, item, true));
  const baseTotals = computeOrderTotals(
    resolvedItems,
    input.discountTotal,
    input.address.deliveryFee,
  );
  const exclusiveTaxAddition =
    input.taxSnapshot && !input.taxSnapshot.inclusive
      ? Math.max(0, Math.round(input.taxSnapshot.amount))
      : 0;
  const totals = {
    ...baseTotals,
    total: baseTotals.total + exclusiveTaxAddition,
  };
  const prefix =
    input.referencePrefix
      ?.trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || 'JTZ';

  const hasPersonalization = resolvedItems.some(i => !!i.snapshot.personalization);
  const order: AdminOrder = {
    id: randomUUID(),
    reference: nextSeq(orders, prefix),
    trackingToken: randomBytes(16).toString('hex'),
    source: input.source,
    status: 'open',
    paymentStatus: 'pending',
    fulfillmentStatus: 'unfulfilled',
    personalizationStatus: hasPersonalization ? 'pending' : 'not-required',
    customer: { ...input.customer },
    address: { ...input.address },
    items: resolvedItems,
    payments: [],
    amountPaid: 0,
    amountRefunded: 0,
    ...totals,
    ...(input.taxSnapshot
      ? {
          taxTotal: Math.round(input.taxSnapshot.amount),
          taxSnapshot: structuredClone(input.taxSnapshot),
        }
      : {}),
    ...(input.appliedDiscounts?.length
      ? { appliedDiscounts: structuredClone(input.appliedDiscounts) }
      : {}),
    packingChecklist: { ...emptyPackingChecklist },
    fulfillments: [],
    notes: input.notes?.trim()
      ? [
          {
            id: randomUUID(),
            at: now,
            author: 'Local development',
            text: input.notes.trim().slice(0, 1000),
          },
        ]
      : [],
    timeline: [],
    createdAt: now,
    updatedAt: now,
    cancelledAt: null,
    cancellationReason: null,
    refundReviewRequired: false,
  };

  appendTimeline(
    order,
    'order-created',
    'Order created',
    `Created via ${input.source} (${resolvedItems.length} line item${resolvedItems.length === 1 ? '' : 's'}).`,
    true,
  );

  if (input.payment?.recordNow) {
    order.payments.push({
      id: randomUUID(),
      kind: 'manual-dev',
      method: input.payment.method || 'Manual development payment',
      amount: order.total,
      reference: input.payment.reference.trim(),
      notes: (input.payment.notes ?? '').trim().slice(0, 500),
      recordedAt: now,
      recordedBy: 'Local development',
    });
    order.amountPaid = order.total;
    order.paymentStatus = 'paid';
    appendTimeline(
      order,
      'payment-confirmed',
      'Manual development payment recorded',
      `${input.payment.method || 'Manual'} · Ref: ${input.payment.reference || 'N/A'}`,
      true,
    );
  } else {
    appendTimeline(
      order,
      'payment-pending',
      'Payment pending',
      'Awaiting payment confirmation.',
      false,
    );
  }

  if (input.reserveImmediately || order.paymentStatus === 'paid') {
    for (const item of order.items) reserveItemInState(inventory, catalogue, order, item, now);
    if (order.items.some(i => i.reservedQuantity > 0)) {
      appendTimeline(
        order,
        'inventory-reserved',
        'Inventory reserved',
        'Available stock allocated to this order.',
        false,
      );
    }
  }

  if (hasPersonalization && order.paymentStatus === 'paid') {
    const count = ensurePersonalizationJobs(orders, order, now);
    if (count > 0)
      appendTimeline(
        order,
        'personalization-requested',
        'Personalization jobs created',
        `${count} printing job${count === 1 ? '' : 's'} queued.`,
        true,
      );
  }

  if (input.draftId) {
    orders.drafts = orders.drafts.filter(d => d.id !== input.draftId);
  }

  orders.orders.unshift(order);
  return { orders, inventory, order };
}

export function recordManualPayment(
  currentOrders: OrdersState,
  currentInventory: InventoryState,
  catalogue: Catalogue,
  input: {
    orderId: string;
    method: string;
    amount: number;
    reference: string;
    notes?: string;
    idempotencyKey?: string;
  },
): { orders: OrdersState; inventory: InventoryState } {
  if (!natural(input.amount) || input.amount <= 0)
    throw new OrderError('Payment amount must be a positive whole TZS amount.');
  const orders = structuredClone(currentOrders);
  const inventory = structuredClone(currentInventory);
  if (recordKey(orders, input.idempotencyKey))
    return { orders: currentOrders, inventory: currentInventory };

  const order = orders.orders.find(o => o.id === input.orderId);
  if (!order) throw new OrderError('Order not found.', 404);
  if (order.status === 'cancelled' || order.status === 'archived')
    throw new OrderError('Cannot record payment for a cancelled or archived order.');
  if (order.paymentStatus === 'paid') throw new OrderError('Order is already marked paid.');

  const now = new Date().toISOString();
  order.payments.push({
    id: randomUUID(),
    kind: 'manual-dev',
    method: input.method.trim() || 'Manual development payment',
    amount: input.amount,
    reference: input.reference.trim().slice(0, 120),
    notes: (input.notes ?? '').trim().slice(0, 500),
    recordedAt: now,
    recordedBy: 'Local development',
  });
  order.amountPaid += input.amount;
  order.paymentStatus = order.amountPaid >= order.total ? 'paid' : 'under-review';
  order.updatedAt = now;

  appendTimeline(
    order,
    'payment-confirmed',
    order.paymentStatus === 'paid'
      ? 'Manual development payment recorded'
      : 'Partial payment recorded (under review)',
    `${input.method} · TZS ${input.amount.toLocaleString('en-TZ')}${input.reference ? ` · Ref ${input.reference}` : ''}`,
    order.paymentStatus === 'paid',
  );

  if (order.paymentStatus === 'paid') {
    for (const item of order.items) reserveItemInState(inventory, catalogue, order, item, now);
    const jobs = ensurePersonalizationJobs(orders, order, now);
    if (jobs > 0)
      appendTimeline(
        order,
        'personalization-requested',
        'Personalization jobs created',
        `${jobs} printing job${jobs === 1 ? '' : 's'} queued.`,
        true,
      );
  }

  return { orders, inventory };
}

export function startProcessingOrder(
  currentOrders: OrdersState,
  currentInventory: InventoryState,
  catalogue: Catalogue,
  orderId: string,
): { orders: OrdersState; inventory: InventoryState } {
  const orders = structuredClone(currentOrders);
  const inventory = structuredClone(currentInventory);
  const order = orders.orders.find(o => o.id === orderId);
  if (!order) throw new OrderError('Order not found.', 404);
  if (order.status !== 'open') throw new OrderError('Only open orders can start processing.');
  if (order.fulfillmentStatus !== 'unfulfilled')
    throw new OrderError('Order is already being processed or fulfilled.');

  const now = new Date().toISOString();
  for (const item of order.items) reserveItemInState(inventory, catalogue, order, item, now);
  const createdJobs = ensurePersonalizationJobs(orders, order, now);

  order.fulfillmentStatus = 'processing';
  order.updatedAt = now;
  appendTimeline(
    order,
    'processing-started',
    'Order processing started',
    createdJobs > 0
      ? `Inventory reserved and ${createdJobs} personalization job${createdJobs === 1 ? '' : 's'} created.`
      : 'Inventory reserved and order queued for picking.',
    true,
  );

  return { orders, inventory };
}

export function updateOrderFulfillmentProgress(
  currentOrders: OrdersState,
  input: {
    orderId: string;
    picked?: { orderItemId: string; pickedQuantity: number }[];
    packingChecklist?: PackingChecklist;
    markReady?: boolean;
  },
): OrdersState {
  const orders = structuredClone(currentOrders);
  const order = orders.orders.find(o => o.id === input.orderId);
  if (!order) throw new OrderError('Order not found.', 404);
  if (order.status !== 'open') throw new OrderError('Only open orders can be updated.');

  const now = new Date().toISOString();
  if (input.picked) {
    for (const entry of input.picked) {
      const item = order.items.find(i => i.id === entry.orderItemId);
      if (!item) continue;
      if (
        !natural(entry.pickedQuantity) ||
        entry.pickedQuantity > item.quantity - item.fulfilledQuantity
      ) {
        throw new OrderError(
          `Picked quantity for ${item.snapshot.sku} cannot exceed remaining quantity (${item.quantity - item.fulfilledQuantity}).`,
        );
      }
      item.pickedQuantity = entry.pickedQuantity;
    }
  }
  if (input.packingChecklist) order.packingChecklist = { ...input.packingChecklist };
  if (input.markReady) {
    const orderJobs = orders.jobs.filter(j => j.orderId === order.id && j.status !== 'cancelled');
    if (orderJobs.some(j => j.status !== 'completed')) {
      throw new OrderError(
        'All personalization jobs must pass quality control before marking ready to dispatch.',
      );
    }
    order.fulfillmentStatus = 'ready-to-dispatch';
    appendTimeline(
      order,
      'order-packed',
      'Order packed and ready to dispatch',
      'Picking and packing checks completed.',
      true,
    );
  }
  order.updatedAt = now;
  return orders;
}

export function dispatchFulfillment(
  currentOrders: OrdersState,
  currentInventory: InventoryState,
  catalogue: Catalogue,
  input: {
    idempotencyKey?: string;
    orderId: string;
    deliveryMethod: string;
    provider: string;
    trackingReference: string;
    notes: string;
    items: { orderItemId: string; quantity: number }[];
  },
): { orders: OrdersState; inventory: InventoryState } {
  if (!input.items.length) throw new OrderError('Select at least one item quantity to dispatch.');
  const orders = structuredClone(currentOrders);
  const inventory = structuredClone(currentInventory);
  if (recordKey(orders, input.idempotencyKey))
    return { orders: currentOrders, inventory: currentInventory };

  const order = orders.orders.find(o => o.id === input.orderId);
  if (!order) throw new OrderError('Order not found.', 404);
  if (order.status !== 'open') throw new OrderError('Only open orders can be dispatched.');

  const now = new Date().toISOString();
  const dispatchedItems: {
    orderItemId: string;
    sku: string;
    productName: string;
    size: string;
    quantity: number;
  }[] = [];

  for (const line of input.items) {
    if (!natural(line.quantity) || line.quantity <= 0)
      throw new OrderError('Dispatch quantity must be a positive whole number.');
    const item = order.items.find(i => i.id === line.orderItemId);
    if (!item) throw new OrderError('Order item not found.');
    const remaining = item.quantity - item.fulfilledQuantity;
    if (line.quantity > remaining) {
      throw new OrderError(
        `Cannot dispatch ${line.quantity} of ${item.snapshot.sku}; only ${remaining} remaining.`,
      );
    }

    // Personalization gate: block dispatch of personalized items whose job is not quality-approved
    if (item.snapshot.personalization) {
      const job = orders.jobs.find(
        j => j.orderId === order.id && j.orderItemId === item.id && j.status !== 'cancelled',
      );
      if (!job || job.status !== 'completed') {
        throw new OrderError(
          `Personalized item ${item.snapshot.sku} cannot be dispatched until its printing job passes quality control.`,
        );
      }
    }

    // Deduct physical onHand and release reservation exactly once
    const product = catalogue.products.find(p => p.id === item.snapshot.productId);
    const variant = product?.variants.find(v => v.id === item.snapshot.variantId);
    const row =
      product && variant
        ? variantInventoryRow(catalogue, inventory, product, variant, item.locationId)
        : undefined;

    if (row && row.tracked && row.verified) {
      const prev = balanceAt(inventory, item.snapshot.variantId, item.locationId);
      const prevAvail = availableUnits(prev);
      const releaseReserved = Math.min(item.reservedQuantity, line.quantity);
      const unreservedPortion = line.quantity - releaseReserved;
      if (unreservedPortion > prevAvail && row.config.policy !== 'allow-backorder') {
        throw new OrderError(
          `Insufficient stock to dispatch ${line.quantity} of ${item.snapshot.sku}.`,
        );
      }
      if (prev.onHand < line.quantity) {
        throw new OrderError(
          `Physical on-hand stock for ${item.snapshot.sku} (${prev.onHand}) is below dispatch quantity (${line.quantity}).`,
        );
      }
      const next: InventoryBalance = {
        ...prev,
        onHand: prev.onHand - line.quantity,
        reserved: Math.max(0, prev.reserved - releaseReserved),
        updatedAt: now,
      };
      upsertBalance(inventory, next);
      item.reservedQuantity -= releaseReserved;

      const loc = inventory.locations.find(l => l.id === item.locationId);
      pushMovement(inventory, {
        date: now,
        productId: item.snapshot.productId,
        productName: item.snapshot.productName,
        variantId: item.snapshot.variantId,
        size: item.snapshot.size,
        sku: item.snapshot.sku,
        locationId: item.locationId,
        locationName: loc?.name ?? 'Location',
        type: 'order-fulfilled',
        delta: -line.quantity,
        previousOnHand: prev.onHand,
        newOnHand: next.onHand,
        previousAvailable: prevAvail,
        newAvailable: availableUnits(next),
        performedBy: 'Local development',
        reason: 'other',
        externalRef: order.reference,
        notes: `Dispatched for order ${order.reference}${input.trackingReference ? ` (${input.trackingReference})` : ''}`,
      });
    }

    item.fulfilledQuantity += line.quantity;
    item.pickedQuantity = Math.max(0, item.pickedQuantity - line.quantity);
    dispatchedItems.push({
      orderItemId: item.id,
      sku: item.snapshot.sku,
      productName: item.snapshot.productName,
      size: item.snapshot.size,
      quantity: line.quantity,
    });
  }

  const ref = nextSeq(orders, 'FUL');
  order.fulfillments.unshift({
    id: randomUUID(),
    reference: ref,
    dispatchedAt: now,
    deliveredAt: null,
    deliveryMethod: input.deliveryMethod.trim() || order.address.method || 'Standard delivery',
    provider: input.provider.trim().slice(0, 120),
    trackingReference: input.trackingReference.trim().slice(0, 120),
    notes: input.notes.trim().slice(0, 500),
    items: dispatchedItems,
  });

  const allFulfilled = order.items.every(i => i.fulfilledQuantity >= i.quantity);
  order.fulfillmentStatus = allFulfilled ? 'dispatched' : 'partially-fulfilled';
  order.updatedAt = now;

  appendTimeline(
    order,
    'order-dispatched',
    allFulfilled ? 'Shipment dispatched' : 'Partial shipment dispatched',
    `${ref}${input.provider ? ` · ${input.provider}` : ''}${input.trackingReference ? ` · Tracking ${input.trackingReference}` : ''}`,
    true,
  );

  return { orders, inventory };
}

export function markOrderDelivered(currentOrders: OrdersState, orderId: string): OrdersState {
  const orders = structuredClone(currentOrders);
  const order = orders.orders.find(o => o.id === orderId);
  if (!order) throw new OrderError('Order not found.', 404);
  if (order.fulfillmentStatus !== 'dispatched')
    throw new OrderError('Order must be dispatched before marking delivered.');

  const now = new Date().toISOString();
  for (const ful of order.fulfillments) {
    if (!ful.deliveredAt) ful.deliveredAt = now;
  }
  order.fulfillmentStatus = 'delivered';
  if (order.paymentStatus === 'paid') order.status = 'completed';
  order.updatedAt = now;
  appendTimeline(order, 'order-delivered', 'Order delivered', 'Delivery confirmed.', true);
  return orders;
}

const allowedJobTransitions: Record<
  PersonalizationJob['status'],
  readonly PersonalizationJob['status'][]
> = {
  pending: ['in-progress', 'cancelled'],
  'in-progress': ['quality-check', 'rework-required', 'cancelled'],
  'quality-check': ['completed', 'rework-required'],
  'rework-required': ['in-progress', 'cancelled'],
  completed: [],
  cancelled: [],
};

export function updatePersonalizationJob(
  currentOrders: OrdersState,
  input: {
    jobId: string;
    nextStatus?: PersonalizationJob['status'];
    notes?: string;
    printingMethod?: string;
    reworkReason?: string;
    checklist?: QualityChecklist;
  },
): OrdersState {
  const orders = structuredClone(currentOrders);
  const job = orders.jobs.find(j => j.id === input.jobId);
  if (!job) throw new OrderError('Personalization job not found.', 404);

  const now = new Date().toISOString();
  if (input.notes !== undefined) job.notes = input.notes.trim().slice(0, 1000);
  if (input.printingMethod !== undefined)
    job.printingMethod = input.printingMethod.trim().slice(0, 120);
  if (input.checklist) job.checklist = { ...input.checklist };

  if (input.nextStatus && input.nextStatus !== job.status) {
    if (!allowedJobTransitions[job.status].includes(input.nextStatus)) {
      throw new OrderError(
        `Cannot move personalization job from ${job.status} to ${input.nextStatus}.`,
      );
    }
    if (input.nextStatus === 'completed') {
      const checks = job.checklist;
      if (!Object.values(checks).every(Boolean)) {
        throw new OrderError('Complete every quality control check before approving the job.');
      }
      job.completedAt = now;
    }
    if (input.nextStatus === 'in-progress' && !job.startedAt) job.startedAt = now;
    if (input.nextStatus === 'rework-required') {
      const reason = (input.reworkReason ?? '').trim();
      if (!reason) throw new OrderError('Provide a rework reason when requesting rework.');
      job.reworkReason = reason.slice(0, 500);
    }
    job.status = input.nextStatus;

    const order = orders.orders.find(o => o.id === job.orderId);
    if (order) {
      const orderJobs = orders.jobs.filter(j => j.orderId === order.id);
      order.personalizationStatus = deriveOrderPersonalizationStatus(orderJobs);
      order.updatedAt = now;
      if (input.nextStatus === 'completed') {
        appendTimeline(
          order,
          'personalization-completed',
          `Personalization approved (${job.reference})`,
          `${job.customName} ${job.customNumber} passed QC.`,
          true,
        );
      } else if (input.nextStatus === 'rework-required') {
        appendTimeline(
          order,
          'personalization-rework',
          `Personalization rework requested (${job.reference})`,
          job.reworkReason,
          false,
        );
      } else if (input.nextStatus === 'in-progress') {
        appendTimeline(
          order,
          'personalization-started',
          `Printing started (${job.reference})`,
          `${job.productName} · ${job.size}`,
          true,
        );
      }
    }
  }
  return orders;
}

export function recordPersonalizationDamage(
  currentOrders: OrdersState,
  currentInventory: InventoryState,
  input: { jobId: string; quantity: number; note: string },
): { orders: OrdersState; inventory: InventoryState } {
  if (!natural(input.quantity) || input.quantity <= 0)
    throw new OrderError('Damaged quantity must be a positive whole number.');
  const orders = structuredClone(currentOrders);
  const inventory = structuredClone(currentInventory);
  const job = orders.jobs.find(j => j.id === input.jobId);
  if (!job) throw new OrderError('Personalization job not found.', 404);

  const now = new Date().toISOString();
  const prev = balanceAt(inventory, job.variantId, job.locationId);
  const prevAvail = availableUnits(prev);
  if (input.quantity > prevAvail) {
    throw new OrderError(
      `Cannot mark ${input.quantity} damaged; only ${prevAvail} available at this location.`,
    );
  }
  const next: InventoryBalance = {
    ...prev,
    unavailable: prev.unavailable + input.quantity,
    updatedAt: now,
  };
  upsertBalance(inventory, next);

  const loc = inventory.locations.find(l => l.id === job.locationId);
  pushMovement(inventory, {
    date: now,
    productId: job.productId,
    productName: job.productName,
    variantId: job.variantId,
    size: job.size,
    sku: job.sku,
    locationId: job.locationId,
    locationName: loc?.name ?? 'Location',
    type: 'damaged',
    delta: -input.quantity,
    previousOnHand: prev.onHand,
    newOnHand: next.onHand,
    previousAvailable: prevAvail,
    newAvailable: availableUnits(next),
    performedBy: 'Local development',
    reason: 'damaged',
    externalRef: job.reference,
    notes: `Personalization damage incident: ${input.note.trim()}`,
  });

  job.damageIncidents.unshift({
    id: randomUUID(),
    at: now,
    quantity: input.quantity,
    note: input.note.trim().slice(0, 500),
  });
  job.status = 'rework-required';
  job.reworkReason = `Printing damage recorded (${input.quantity} unit${input.quantity === 1 ? '' : 's'})`;
  return { orders, inventory };
}

export function cancelOrder(
  currentOrders: OrdersState,
  currentInventory: InventoryState,
  input: { orderId: string; reason: CancellationReason; notes?: string },
): { orders: OrdersState; inventory: InventoryState } {
  const orders = structuredClone(currentOrders);
  const inventory = structuredClone(currentInventory);
  const order = orders.orders.find(o => o.id === input.orderId);
  if (!order) throw new OrderError('Order not found.', 404);
  if (order.status === 'cancelled') throw new OrderError('Order is already cancelled.');
  if (order.fulfillmentStatus === 'delivered' || order.fulfillmentStatus === 'returned') {
    throw new OrderError('Delivered orders cannot be cancelled. Create a return request instead.');
  }

  const now = new Date().toISOString();
  for (const item of order.items) {
    if (item.reservedQuantity > 0) {
      releaseItemReservation(
        inventory,
        order,
        item,
        item.reservedQuantity,
        now,
        `Released on cancellation of ${order.reference}`,
      );
    }
  }

  for (const job of orders.jobs) {
    if (
      job.orderId === order.id &&
      ['pending', 'in-progress', 'rework-required'].includes(job.status)
    ) {
      job.status = 'cancelled';
    }
  }
  order.personalizationStatus = deriveOrderPersonalizationStatus(
    orders.jobs.filter(j => j.orderId === order.id),
  );
  order.status = 'cancelled';
  order.cancelledAt = now;
  order.cancellationReason = input.reason;
  if (order.amountPaid > order.amountRefunded) order.refundReviewRequired = true;
  if (input.notes?.trim()) {
    order.notes.unshift({
      id: randomUUID(),
      at: now,
      author: 'Local development',
      text: `Cancellation note: ${input.notes.trim()}`,
    });
  }
  order.updatedAt = now;

  appendTimeline(
    order,
    'order-cancelled',
    'Order cancelled',
    `Reason: ${input.reason}.${order.refundReviewRequired ? ' Paid amount flagged for refund review.' : ''}`,
    true,
  );

  return { orders, inventory };
}

export function createReturnRequest(
  currentOrders: OrdersState,
  input: {
    orderId: string;
    reason: ReturnReason;
    explanation: string;
    internalNotes?: string;
    items: { orderItemId: string; quantity: number }[];
  },
): { orders: OrdersState; returnRequest: ReturnRequest } {
  if (!input.items.length) throw new OrderError('Select at least one fulfilled item to return.');
  const orders = structuredClone(currentOrders);
  const order = orders.orders.find(o => o.id === input.orderId);
  if (!order) throw new OrderError('Order not found.', 404);

  const now = new Date().toISOString();
  const returnItems = input.items.map(entry => {
    if (!natural(entry.quantity) || entry.quantity <= 0)
      throw new OrderError('Return quantity must be a positive whole number.');
    const item = order.items.find(i => i.id === entry.orderItemId);
    if (!item) throw new OrderError('Order item not found.');
    const openReturnQty = orders.returns
      .filter(r => r.orderId === order.id && !['rejected', 'cancelled'].includes(r.status))
      .flatMap(r => r.items)
      .filter(ri => ri.orderItemId === item.id)
      .reduce((s, ri) => s + ri.quantity, 0);
    const eligible = item.fulfilledQuantity - openReturnQty;
    if (entry.quantity > eligible) {
      throw new OrderError(
        `Cannot return ${entry.quantity} of ${item.snapshot.sku}; only ${eligible} fulfilled unit${eligible === 1 ? '' : 's'} eligible.`,
      );
    }
    return {
      orderItemId: item.id,
      productName: item.snapshot.productName,
      size: item.snapshot.size,
      sku: item.snapshot.sku,
      variantId: item.snapshot.variantId,
      locationId: item.locationId,
      quantity: entry.quantity,
      unitRefund: lineEffectiveUnitPrice(item.snapshot),
      personalized: !!item.snapshot.personalization,
      received: false,
      condition: '',
      restockDecision: 'pending' as RestockDecision,
      inspectionNotes: '',
      inventoryApplied: false,
    };
  });

  const refundAmount = returnItems.reduce((sum, i) => sum + i.unitRefund * i.quantity, 0);
  const returnRequest: ReturnRequest = {
    id: randomUUID(),
    reference: nextSeq(orders, 'RET'),
    orderId: order.id,
    orderReference: order.reference,
    customerName: customerFullName(order.customer),
    status: 'requested',
    reason: input.reason,
    explanation: input.explanation.trim().slice(0, 1000),
    internalNotes: (input.internalNotes ?? '').trim().slice(0, 1000),
    requestedAt: now,
    completedAt: null,
    refundRequired: order.amountPaid > 0,
    refundAmount,
    items: returnItems,
  };

  orders.returns.unshift(returnRequest);
  appendTimeline(
    order,
    'return-requested',
    `Return requested (${returnRequest.reference})`,
    `Reason: ${input.reason}`,
    false,
  );
  return { orders, returnRequest };
}

export function updateReturnRequest(
  currentOrders: OrdersState,
  currentInventory: InventoryState,
  input: {
    returnId: string;
    status?: ReturnStatus;
    internalNotes?: string;
    inspections?: {
      orderItemId: string;
      received: boolean;
      condition: string;
      restockDecision: RestockDecision;
      inspectionNotes: string;
    }[];
  },
): { orders: OrdersState; inventory: InventoryState } {
  const orders = structuredClone(currentOrders);
  const inventory = structuredClone(currentInventory);
  const ret = orders.returns.find(r => r.id === input.returnId);
  if (!ret) throw new OrderError('Return request not found.', 404);
  if (ret.status === 'completed' || ret.status === 'cancelled') {
    throw new OrderError('Completed or cancelled returns are read-only.');
  }

  const now = new Date().toISOString();
  if (input.internalNotes !== undefined)
    ret.internalNotes = input.internalNotes.trim().slice(0, 1000);

  if (input.inspections) {
    for (const insp of input.inspections) {
      const line = ret.items.find(i => i.orderItemId === insp.orderItemId);
      if (!line) continue;
      line.received = insp.received;
      line.condition = insp.condition.trim().slice(0, 200);
      line.restockDecision = insp.restockDecision;
      line.inspectionNotes = insp.inspectionNotes.trim().slice(0, 500);

      if (
        !line.inventoryApplied &&
        line.received &&
        line.restockDecision !== 'pending' &&
        line.restockDecision !== 'none'
      ) {
        const prev = balanceAt(inventory, line.variantId, line.locationId);
        const prevAvail = availableUnits(prev);
        const loc = inventory.locations.find(l => l.id === line.locationId);
        const next: InventoryBalance = {
          ...prev,
          onHand: prev.onHand + line.quantity,
          unavailable:
            line.restockDecision === 'restock'
              ? prev.unavailable
              : prev.unavailable + line.quantity,
          updatedAt: now,
        };
        upsertBalance(inventory, next);

        pushMovement(inventory, {
          date: now,
          productId: '',
          productName: line.productName,
          variantId: line.variantId,
          size: line.size,
          sku: line.sku,
          locationId: line.locationId,
          locationName: loc?.name ?? 'Location',
          type: line.restockDecision === 'damaged' ? 'damaged' : 'return-received',
          delta: line.restockDecision === 'restock' ? line.quantity : 0,
          previousOnHand: prev.onHand,
          newOnHand: next.onHand,
          previousAvailable: prevAvail,
          newAvailable: availableUnits(next),
          performedBy: 'Local development',
          reason: 'customer-return',
          externalRef: ret.reference,
          notes: `Return inspection (${line.restockDecision}): ${line.inspectionNotes || line.condition}`,
        });
        line.inventoryApplied = true;
      }
    }
  }

  if (input.status) {
    ret.status = input.status;
    if (input.status === 'completed') {
      ret.completedAt = now;
      const order = orders.orders.find(o => o.id === ret.orderId);
      if (order) {
        for (const item of ret.items) {
          const oi = order.items.find(i => i.id === item.orderItemId);
          if (oi) oi.returnedQuantity += item.quantity;
        }
        if (
          order.items.every(
            i => i.returnedQuantity >= i.fulfilledQuantity && i.fulfilledQuantity > 0,
          )
        ) {
          order.fulfillmentStatus = 'returned';
        }
        if (ret.refundRequired) order.refundReviewRequired = true;
        appendTimeline(
          order,
          'return-completed',
          `Return completed (${ret.reference})`,
          ret.refundRequired
            ? 'Inspection finished; flagged for refund processing.'
            : 'Inspection finished.',
          false,
        );
      }
    }
  }

  return { orders, inventory };
}

export function addOrderNote(
  currentOrders: OrdersState,
  orderId: string,
  text: string,
): OrdersState {
  const clean = text.trim();
  if (!clean) throw new OrderError('Enter a note before saving.');
  const orders = structuredClone(currentOrders);
  const order = orders.orders.find(o => o.id === orderId);
  if (!order) throw new OrderError('Order not found.', 404);
  const now = new Date().toISOString();
  order.notes.unshift({
    id: randomUUID(),
    at: now,
    author: 'Local development',
    text: clean.slice(0, 1000),
  });
  order.updatedAt = now;
  return orders;
}

export function updateOrderDelivery(
  currentOrders: OrdersState,
  orderId: string,
  address: OrderAddress,
): OrdersState {
  const orders = structuredClone(currentOrders);
  const order = orders.orders.find(o => o.id === orderId);
  if (!order) throw new OrderError('Order not found.', 404);
  if (['dispatched', 'delivered', 'returned'].includes(order.fulfillmentStatus)) {
    throw new OrderError('Delivery details cannot be edited after dispatch.');
  }
  order.address = { ...address };
  const totals = computeOrderTotals(order.items, order.discountTotal, address.deliveryFee);
  Object.assign(order, totals);
  order.updatedAt = new Date().toISOString();
  appendTimeline(
    order,
    'delivery-updated',
    'Delivery details updated',
    `${address.region} ${address.district} ${address.street}`.trim(),
    false,
  );
  return orders;
}

export function archiveOrder(currentOrders: OrdersState, orderId: string): OrdersState {
  const orders = structuredClone(currentOrders);
  const order = orders.orders.find(o => o.id === orderId);
  if (!order) throw new OrderError('Order not found.', 404);
  if (order.status !== 'completed' && order.status !== 'cancelled') {
    throw new OrderError('Only completed or cancelled orders can be archived.');
  }
  order.status = 'archived';
  order.updatedAt = new Date().toISOString();
  appendTimeline(order, 'order-archived', 'Order archived', 'Moved to archive.', false);
  return orders;
}

export function exportOrdersCsv(orders: readonly AdminOrder[]): string {
  const esc = (v: string | number) =>
    /[",\r\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v);
  const headers = [
    'Reference',
    'Date',
    'Customer',
    'Phone',
    'Source',
    'Items',
    'Subtotal',
    'Personalization',
    'Discount',
    'Delivery',
    'Total',
    'Paid',
    'Order status',
    'Payment status',
    'Fulfillment status',
    'Personalization status',
  ];
  const rows = orders.map(o => [
    o.reference,
    o.createdAt,
    customerFullName(o.customer),
    o.customer.phone,
    o.source,
    o.items.reduce((s, i) => s + i.quantity, 0),
    o.merchandiseSubtotal,
    o.personalizationTotal,
    o.discountTotal,
    o.deliveryFee,
    o.total,
    o.amountPaid,
    o.status,
    o.paymentStatus,
    o.fulfillmentStatus,
    o.personalizationStatus,
  ]);
  return [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\r\n');
}
