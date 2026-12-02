import 'server-only';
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
          orders: [],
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

  async readOrder(): Promise<AccountOrder | null> {
    // Customer order history belongs to Phase 12.4; never fabricate order records.
    return null;
  },
};

export async function openAccount(adapter: AccountService = httpAccountService) {
  const session = await readCustomerSession();
  return session ? { session, service: adapter } : null;
}
