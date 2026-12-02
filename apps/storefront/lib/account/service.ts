import 'server-only';
import type { CommerceOrder } from '../commerce-api';
import type { TrackingStage } from '../orders/model';
import { cookies } from 'next/headers';
import type { TanzanianPhone } from '../checkout/model';
import { readCustomerSession, type AuthSession } from '../auth/service';
import type {
  AccountData,
  AccountOrder,
  CustomerAddress,
  CustomerDeviceSession,
  CustomerPreferences,
} from './model';

export interface AccountService {
  readAccount(session: AuthSession): Promise<AccountData>;
  readOrder(session: AuthSession, reference: string): Promise<AccountOrder | null>;
}

function resolveUpstreamBaseUrl(): string {
  return (
    process.env.INTERNAL_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    'http://127.0.0.1:3002'
  ).replace(/\/+$/, '');
}

async function serializeRequestCookieHeader(): Promise<string> {
  const store = await cookies();
  return store
    .getAll()
    .map(item => `${item.name}=${encodeURIComponent(item.value)}`)
    .join('; ');
}

const stages: Record<string, TrackingStage> = {
  OrderCreated: 'received',
  OrderConfirmed: 'confirmed',
  FulfillmentCreated: 'preparing',
  PersonalizationCompleted: 'personalizing',
  FulfillmentPacked: 'ready',
  ShipmentDispatched: 'dispatched',
  ShipmentDelivered: 'delivered',
};

export function accountOrder(row: CommerceOrder): AccountOrder {
  const timeline = row.timeline.flatMap(event =>
    stages[event.kind] ? [{ stage: stages[event.kind], at: event.createdAt }] : [],
  );
  const delivered = row.items.length > 0 && row.items.every(item => item.delivered);
  const latestShipment = row.shipments.find(shipment => shipment.tracking);
  return {
    liveOrderId: row.id,
    reference: row.reference,
    createdAt: row.createdAt,
    status: delivered
      ? 'completed'
      : row.status === 'pending_payment'
        ? 'pending-payment'
        : row.status === 'confirmed'
          ? 'confirmed'
          : 'cancelled',
    payment:
      row.paymentState === 'paid' ? 'paid' : row.status === 'expired' ? 'expired' : 'pending',
    fulfillment: delivered
      ? 'delivered'
      : row.shipments.some(
            shipment => shipment.status === 'dispatched' || shipment.status === 'delivered',
          )
        ? 'dispatched'
        : row.shipments.length
          ? 'preparing'
          : 'unfulfilled',
    items: row.items.map(item => ({
      id: item.id,
      product: {
        productId: item.slug,
        slug: item.slug,
        name: item.title,
        image: item.image ?? undefined,
        unitPrice: item.unitPriceTzs,
      },
      configuration: {
        variantId: item.variantId,
        size: item.size,
        edition: item.edition,
        editionId: 'standard',
        personalization: item.printing ?? undefined,
      },
      quantity: item.quantity,
      total: (item.unitPriceTzs + item.unitPrintingTzs) * item.quantity,
    })),
    pricing: {
      currency: 'TZS',
      merchandise: row.subtotalTzs,
      personalization: row.printingTzs,
      discount: 0,
      delivery: row.deliveryTzs,
      total: row.totalTzs,
    },
    contact: { name: '' },
    delivery: {
      method: row.deliveryMethod,
      maskedAddress: [],
      trackingNumber: latestShipment?.tracking ?? undefined,
    },
    timeline,
    plannedStages: [],
    returnableItemIds: row.items.filter(item => item.delivered).map(item => item.id),
  };
}

async function commerce(path: string, cookieHeader: string) {
  return fetch(`${resolveUpstreamBaseUrl()}/api/v1/account/${path}`, {
    headers: { Accept: 'application/json', Cookie: cookieHeader },
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
}

const httpAccountService: AccountService = {
  async readAccount(session: AuthSession): Promise<AccountData> {
    const cookieHeader = await serializeRequestCookieHeader();
    try {
      const res = await fetch(`${resolveUpstreamBaseUrl()}/api/v1/account/overview`, {
        headers: { Accept: 'application/json', Cookie: cookieHeader },
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      });

      if (res.ok) {
        const body = (await res.json()) as {
          customer: {
            firstName: string;
            lastName: string;
            email: string | null;
            phone: string | null;
            emailVerified: boolean;
            phoneVerified: boolean;
          };
          addresses: Array<{
            id: string;
            label: string;
            recipient: string;
            phone: string;
            region: string;
            district: string;
            ward?: string;
            street: string;
            building?: string;
            landmark?: string;
            instructions?: string;
            isDefault: boolean;
          }>;
          preferences: CustomerPreferences;
          sessions: CustomerDeviceSession[];
        };

        const mappedAddresses: CustomerAddress[] = body.addresses.map(addr => ({
          id: addr.id,
          label: addr.label,
          recipient: addr.recipient,
          phone: addr.phone as TanzanianPhone,
          region: addr.region,
          district: addr.district,
          ward: addr.ward ?? '',
          street: addr.street,
          building: addr.building ?? '',
          landmark: addr.landmark ?? '',
          instructions: addr.instructions ?? '',
          isDefault: addr.isDefault,
        }));

        return {
          profile: {
            firstName: body.customer.firstName,
            lastName: body.customer.lastName,
            email: body.customer.email ?? undefined,
            phone: (body.customer.phone as TanzanianPhone | null) ?? undefined,
            emailVerified: body.customer.emailVerified,
            phoneVerified: body.customer.phoneVerified,
          },
          orders: await commerce('orders', cookieHeader)
            .then(async response =>
              response.ok ? ((await response.json()) as CommerceOrder[]).map(accountOrder) : [],
            )
            .catch(() => []),
          addresses: mappedAddresses,
          preferences: body.preferences,
          sessions: body.sessions,
        };
      }
    } catch {
      // Fallback to authenticated session identity if overview call fails transiently
    }

    return {
      profile: {
        firstName: session.customer.firstName,
        lastName: session.customer.lastName,
        email: session.customer.email,
        phone: session.customer.phone,
        emailVerified: session.customer.emailVerified,
        phoneVerified: session.customer.phoneVerified,
      },
      orders: [],
      addresses: [],
      preferences: {
        releases: false,
        offers: false,
        collections: false,
        news: false,
      },
      sessions: [],
    };
  },

  async readOrder(_session, reference): Promise<AccountOrder | null> {
    const response = await commerce(
      'orders/' + encodeURIComponent(reference),
      await serializeRequestCookieHeader(),
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('Order details are temporarily unavailable.');
    return accountOrder((await response.json()) as CommerceOrder);
  },
};

export async function openAccount(adapter: AccountService = httpAccountService) {
  const session = await readCustomerSession();
  return session ? { session, service: adapter } : null;
}
