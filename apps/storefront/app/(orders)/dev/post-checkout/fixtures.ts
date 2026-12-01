import 'server-only';
import { lineTotal, orderTotals, type BagItem } from '../../../../lib/bag';
import { currency, products } from '../../../../lib/catalogue';
import type { PaymentMethod } from '../../../../lib/checkout/model';
import type { PaymentAttempt, PaymentState } from '../../../../lib/checkout/payment-provider';
import type { Order, OrderItem } from '../../../../lib/orders/model';

const spain = products.find(product => product.id === 'spain')!;
const club = products.find(product => product.id === 'barcelona')!;

const bag: BagItem[] = [{
  productId: spain.id, variantId: 'spain-M', slug: spain.slug, name: spain.name, image: spain.images[0],
  size: 'M', edition: 'Home jersey', editionId: 'standard', quantity: 1, unitPrice: spain.price, currency, inventory: null,
}, {
  productId: club.id, variantId: 'barcelona-XL', slug: club.slug, name: club.name, image: club.images[0],
  size: 'XL', edition: 'Home jersey', editionId: 'standard', quantity: 2, unitPrice: club.price, currency, inventory: null,
  personalization: { mode: 'custom', name: 'SAMPLE', number: '10', fee: club.personalization!.fee },
}];

const sampleDeliveryFee = 4000;
const pricing = orderTotals(bag, { delivery: sampleDeliveryFee });
const items: OrderItem[] = bag.map((line, index) => ({
  id: `demo-line-${index}`,
  product: { productId: line.productId, slug: line.slug, name: line.name, image: line.image, unitPrice: line.unitPrice },
  configuration: {
    variantId: line.variantId, size: line.size, edition: line.edition, editionId: line.editionId, personalization: line.personalization,
  },
  quantity: line.quantity, total: lineTotal(line),
}));

export const confirmedOrder: Order = {
  reference: 'DEMO-JTZ-2401',
  createdAt: '2026-03-14T08:30:00+03:00',
  status: 'confirmed',
  payment: 'paid',
  fulfillment: 'unfulfilled',
  items,
  pricing: { ...pricing, delivery: sampleDeliveryFee, currency },
  contact: { name: 'Sample Customer', maskedPhone: '+255 ••• ••• 000' },
  delivery: { method: 'Home delivery', maskedAddress: ['Kinondoni', 'Dar es Salaam'] },
  timeline: [{ stage: 'received' }, { stage: 'confirmed' }],
  plannedStages: ['received', 'confirmed', 'preparing', 'personalizing', 'ready', 'dispatched', 'out-for-delivery', 'delivered'],
};

export const unpaidOrder: Order = { ...confirmedOrder,
  status: 'pending-payment', payment: 'pending', timeline: [{ stage: 'received' }],
};

export const trackedOrder: Order = {
  ...confirmedOrder, status: 'processing', fulfillment: 'dispatched',
  timeline: [
    { stage: 'received', at: '2026-03-14T08:30:00+03:00' },
    { stage: 'confirmed', at: '2026-03-14T08:36:00+03:00' },
    { stage: 'preparing', at: '2026-03-14T11:10:00+03:00' },
    { stage: 'personalizing', at: '2026-03-15T10:20:00+03:00' },
    { stage: 'ready', at: '2026-03-15T14:20:00+03:00' },
    { stage: 'dispatched', at: '2026-03-16T10:15:00+03:00' },
  ],
};

export const sampleMethods: readonly PaymentMethod[] = [
  { kind: 'mobile-money', providers: ['m-pesa', 'mixx', 'airtel', 'halo'] },
  { kind: 'card', networks: ['visa', 'mastercard'] },
];

const id = 'DEMO-PMT-2401';
export const paymentSamples = {
  initializing: { state: 'initiating' },
  authorization: { state: 'awaiting-authorization', id },
  processing: { state: 'processing', id },
  verification: { state: 'verifying', id },
  confirmed: { state: 'confirmed', id },
  failed: { state: 'failed', reason: 'declined', retryable: true, reference: { id } },
  funds: { state: 'failed', reason: 'insufficient-funds', retryable: true, reference: { id } },
  provider: { state: 'failed', reason: 'provider-unavailable', retryable: true, reference: { id } },
  expired: { state: 'expired', id },
  cancelled: { state: 'cancelled', id },
  unknown: { state: 'unknown' },
} as const satisfies Record<string, PaymentState>;

export function sampleAttempt(result: PaymentState): PaymentAttempt {
  return {
    orderReference: confirmedOrder.reference,
    method: 'M-Pesa',
    maskedPhone: confirmedOrder.contact.maskedPhone,
    amount: pricing.total,
    result,
  };
}
