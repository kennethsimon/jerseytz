import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { storefrontCatalogueDirectory } from '../local-catalogue';
import { localOrdersRepository } from '../../../admin/lib/orders/repository';
import { customerFullName, lineEffectiveUnitPrice, type AdminOrder } from '../../../admin/lib/orders/model';
import { mediaUrl } from '../../../admin/lib/catalogue/public';
import type { FulfillmentStatus, Order, OrderStatus, PaymentStatus, TrackingStage } from './model';

function maskPhone(phone: string) {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 4 ? `•••• ••• ${digits.slice(-3)}` : undefined;
}

function maskEmail(email: string) {
  const [user, domain] = email.split('@');
  if (!user || !domain) return undefined;
  return `${user[0]}•••@${domain}`;
}

function mapOrderStatus(order: AdminOrder): OrderStatus {
  if (order.status === 'cancelled') return 'cancelled';
  if (order.status === 'completed' || order.status === 'archived') return 'completed';
  if (order.paymentStatus === 'pending' || order.paymentStatus === 'under-review') return 'pending-payment';
  if (order.fulfillmentStatus === 'unfulfilled') return 'confirmed';
  return 'processing';
}

function mapPaymentStatus(status: AdminOrder['paymentStatus']): PaymentStatus {
  if (status === 'paid') return 'paid';
  if (status === 'failed') return 'failed';
  if (status === 'partially-refunded') return 'partially-refunded';
  if (status === 'refunded') return 'refunded';
  return 'pending';
}

function mapFulfillmentStatus(order: AdminOrder): FulfillmentStatus {
  if (order.fulfillmentStatus === 'delivered') return 'delivered';
  if (order.fulfillmentStatus === 'returned') return 'returned';
  if (order.fulfillmentStatus === 'dispatched') return 'dispatched';
  if (order.fulfillmentStatus === 'ready-to-dispatch') return 'ready';
  if (['in-progress', 'quality-check', 'rework-required'].includes(order.personalizationStatus)) return 'personalizing';
  if (order.fulfillmentStatus === 'processing' || order.fulfillmentStatus === 'partially-fulfilled') return 'preparing';
  return 'unfulfilled';
}

function projectToPublicOrder(order: AdminOrder): Order {
  const hasPrint = order.personalizationStatus !== 'not-required';
  const plannedStages: TrackingStage[] = [
    'received',
    'confirmed',
    'preparing',
    ...(hasPrint ? (['personalizing'] as const) : []),
    'ready',
    'dispatched',
    'delivered',
  ];

  const timeline: Order['timeline'] = [
    { stage: 'received', at: order.createdAt },
    ...(order.paymentStatus === 'paid' ? [{ stage: 'confirmed' as const, at: order.payments[0]?.recordedAt ?? order.updatedAt }] : []),
    ...(order.fulfillmentStatus !== 'unfulfilled' ? [{ stage: 'preparing' as const, at: order.updatedAt }] : []),
    ...(hasPrint && order.personalizationStatus === 'completed' ? [{ stage: 'personalizing' as const, at: order.updatedAt }] : []),
    ...(order.fulfillmentStatus === 'ready-to-dispatch' || order.fulfillmentStatus === 'dispatched' || order.fulfillmentStatus === 'delivered'
      ? [{ stage: 'ready' as const, at: order.updatedAt }] : []),
    ...(order.fulfillments[0]?.dispatchedAt ? [{ stage: 'dispatched' as const, at: order.fulfillments[0].dispatchedAt }] : []),
    ...(order.fulfillments[0]?.deliveredAt ? [{ stage: 'delivered' as const, at: order.fulfillments[0].deliveredAt }] : []),
  ];

  const maskedAddress = [order.address.ward, order.address.district, order.address.region].filter(Boolean);

  return {
    reference: order.reference,
    createdAt: order.createdAt,
    status: mapOrderStatus(order),
    payment: mapPaymentStatus(order.paymentStatus),
    fulfillment: mapFulfillmentStatus(order),
    items: order.items.map(item => {
      const unitPrice = lineEffectiveUnitPrice(item.snapshot);
      return {
        id: item.id,
        product: {
          productId: item.snapshot.productId,
          slug: item.snapshot.slug,
          name: item.snapshot.productName,
          image: item.snapshot.image ? mediaUrl({ key: item.snapshot.image, alt: item.snapshot.productName }) : undefined,
          unitPrice,
        },
        configuration: {
          variantId: item.snapshot.variantId,
          size: item.snapshot.size as Order['items'][number]['configuration']['size'],
          edition: item.snapshot.edition,
          editionId: 'standard',
          ...(item.snapshot.personalization
            ? { personalization: { mode: 'custom' as const, name: item.snapshot.personalization.name, number: item.snapshot.personalization.number, fee: item.snapshot.personalization.fee } }
            : {}),
        },
        quantity: item.quantity,
        total: (unitPrice + (item.snapshot.personalization?.fee ?? 0)) * item.quantity,
      };
    }),
    pricing: {
      currency: 'TZS',
      merchandise: order.merchandiseSubtotal,
      personalization: order.personalizationTotal,
      discount: order.discountTotal,
      delivery: order.deliveryFee,
      total: order.total,
    },
    contact: {
      name: customerFullName(order.customer),
      maskedPhone: maskPhone(order.customer.phone),
      maskedEmail: order.customer.email ? maskEmail(order.customer.email) : undefined,
    },
    delivery: {
      method: order.address.method || 'Standard delivery',
      maskedAddress: maskedAddress.length ? maskedAddress : ['Tanzania'],
      trackingNumber: order.fulfillments[0]?.trackingReference || undefined,
    },
    timeline,
    plannedStages,
  };
}

export async function readDevOrderByToken(reference: string, token?: string): Promise<Order | null> {
  if ((process.env.NODE_ENV !== 'development' && process.env.JERSEYTZ_SIMULATE_PAYMENTS !== 'true') || !token) return null;
  const state = await localOrdersRepository(storefrontCatalogueDirectory()).read();
  const order = state.orders.find(o => o.reference.toLowerCase() === reference.trim().toLowerCase());
  if (!order) return null;
  const a = Buffer.from(order.trackingToken);
  const b = Buffer.from(token.trim());
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return projectToPublicOrder(order);
}
