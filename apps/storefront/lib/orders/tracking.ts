import { normalizeTanzaniaPhone } from '../checkout/model';
import type { FulfillmentStatus, OrderStatus, PaymentStatus, TrackingStage } from './model';

export const orderLabels: Record<OrderStatus, string> = {
  'pending-payment': 'Pending payment', confirmed: 'Confirmed', processing: 'Processing',
  completed: 'Completed', cancelled: 'Cancelled',
};

export const paymentStatusLabels: Record<PaymentStatus, string> = {
  'not-initiated': 'Not initiated', pending: 'Pending', paid: 'Paid', failed: 'Failed', expired: 'Expired',
  cancelled: 'Cancelled', 'partially-refunded': 'Partially refunded', refunded: 'Refunded',
};

export const stageLabels: Record<TrackingStage | FulfillmentStatus, string> = {
  received: 'Order received', confirmed: 'Order confirmed', unfulfilled: 'Awaiting preparation',
  preparing: 'Preparing your jerseys', personalizing: 'Personalization in progress', ready: 'Ready for dispatch',
  dispatched: 'Dispatched', 'out-for-delivery': 'Out for delivery', delivered: 'Delivered', returned: 'Returned',
};

export const majorStages: ReadonlySet<TrackingStage> = new Set(['received', 'confirmed', 'preparing', 'dispatched', 'delivered', 'returned']);

export function formatOrderDate(value: string, time = false) {
  return new Intl.DateTimeFormat('en-TZ', {
    dateStyle: 'medium', ...(time ? { timeStyle: 'short' } : {}), timeZone: 'Africa/Dar_es_Salaam',
  }).format(new Date(value));
}

export function validTrackingContact(method: 'email' | 'phone', value: string) {
  return method === 'phone' ? !!normalizeTanzaniaPhone(value) : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
