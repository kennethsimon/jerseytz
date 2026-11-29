import type { BagItem, Printing, orderTotals } from '../bag';
import type { currency, Size } from '../catalogue';

export type ProductSnapshot = Readonly<Pick<BagItem, 'productId' | 'slug' | 'name' | 'image' | 'unitPrice'>>;
export type ProductConfiguration = Readonly<{
  variantId: string;
  size: Size;
  edition: string;
  editionId: string;
  personalization?: Readonly<Printing>;
}>;

export type OrderItem = Readonly<{
  id: string;
  product: ProductSnapshot;
  configuration: ProductConfiguration;
  quantity: number;
  total: number;
}>;

export type OrderPricing = Readonly<Pick<ReturnType<typeof orderTotals>, 'merchandise' | 'personalization' | 'discount' | 'total'> & {
  currency: typeof currency;
  delivery: number;
}>;

// The presentation layer only receives the contact and destination fields it can show.
export type CustomerContact = Readonly<{ name: string; maskedPhone?: string; maskedEmail?: string }>;
export type OrderDelivery = Readonly<{
  method: string;
  maskedAddress: readonly string[];
  estimatedDate?: string;
  trackingNumber?: string;
}>;

const orderTransitions = {
  'pending-payment': ['confirmed', 'cancelled'],
  confirmed: ['processing', 'completed', 'cancelled'],
  processing: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
} as const;

const paymentTransitions = {
  'not-initiated': ['pending'],
  pending: ['paid', 'failed', 'expired', 'cancelled'],
  paid: ['partially-refunded', 'refunded'],
  failed: ['pending'],
  expired: ['pending'],
  cancelled: ['pending'],
  'partially-refunded': ['refunded'],
  refunded: [],
} as const;

const fulfillmentTransitions = {
  unfulfilled: ['preparing'],
  preparing: ['personalizing', 'ready'],
  personalizing: ['ready'],
  ready: ['dispatched', 'delivered'],
  dispatched: ['out-for-delivery', 'delivered', 'returned'],
  'out-for-delivery': ['delivered', 'returned'],
  delivered: ['returned'],
  returned: [],
} as const;

export type OrderStatus = keyof typeof orderTransitions;
export type PaymentStatus = keyof typeof paymentTransitions;
export type FulfillmentStatus = keyof typeof fulfillmentTransitions;

function allowed<S extends string>(graph: Readonly<Record<S, readonly S[]>>, from: S, to: S) {
  return from === to || graph[from].includes(to);
}

export const canTransitionOrder = (from: OrderStatus, to: OrderStatus) => allowed(orderTransitions, from, to);
export const canTransitionPayment = (from: PaymentStatus, to: PaymentStatus) => allowed(paymentTransitions, from, to);
export const canTransitionFulfillment = (from: FulfillmentStatus, to: FulfillmentStatus) => allowed(fulfillmentTransitions, from, to);

export type TrackingStage = 'received' | 'confirmed' | Exclude<FulfillmentStatus, 'unfulfilled'>;
export type TrackingEvent = Readonly<{ stage: TrackingStage; at?: string }>;

export type Order = Readonly<{
  reference: string;
  createdAt: string;
  status: OrderStatus;
  payment: PaymentStatus;
  fulfillment: FulfillmentStatus;
  items: readonly OrderItem[];
  pricing: OrderPricing;
  contact: CustomerContact;
  delivery: OrderDelivery;
  timeline: readonly TrackingEvent[];
  plannedStages: readonly TrackingStage[];
}>;
