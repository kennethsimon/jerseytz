import 'server-only';
import { cookies } from 'next/headers';
import { accountOrder } from '../account/service';
import type { CommerceOrder } from '../commerce-api';
import { catalogueApiBase } from '../local-catalogue';
import type { PaymentAttempt } from '../checkout/payment-provider';
import type { Order } from './model';

declare const verified: unique symbol;

export type VerifiedOrderAccess = Readonly<{
  [verified]: true;
  orderId: string;
  kind: 'authenticated-customer' | 'verified-guest';
}>;

// Integrations must verify an authenticated session, signed link or completed
// guest challenge before resolving a grant. A reference or contact input
// alone is never a grant. Lookups must bind both the reference and grant.
export interface OrderAccessService {
  resolveAccess(reference: string): Promise<VerifiedOrderAccess | null>;
  readOrder(reference: string, access: VerifiedOrderAccess): Promise<Order | null>;
  readPayment(reference: string, access: VerifiedOrderAccess): Promise<PaymentAttempt | null>;
}

// Challenge requests must share one public response shape and be rate-limited
// even when the reference or address does not match an order.
export interface GuestOrderVerification {
  requestChallenge(input: {
    reference: string;
    contact: { kind: 'phone' | 'email'; value: string };
  }): Promise<{ challengeId: string }>;
  verifyChallenge(input: { challengeId: string; proof: string }): Promise<VerifiedOrderAccess | null>;
}

// Future fulfillment applies this once per order, in the same transaction as
// completion. IDs refer to purchase-time bag allocations, not configuration
// keys, so later additions to the same configuration are retained.
export type BagCompletion = Readonly<{
  orderId: string;
  purchased: readonly { allocationId: string; quantity: number }[];
}>;

export async function readProtectedOrder(
  reference: string, service?: OrderAccessService,
): Promise<Order | null> {
  if (!service) return null;
  const access = await service.resolveAccess(reference);
  return access ? service.readOrder(reference, access) : null;
}

export async function readProtectedPayment(
  reference: string, service?: OrderAccessService,
): Promise<PaymentAttempt | null> {
  if (!service) return null;
  const access = await service.resolveAccess(reference);
  return access ? service.readPayment(reference, access) : null;
}

export async function readLiveOrderByReference(reference: string): Promise<Order | null> {
  if (!/^JTZ-[0-9A-F]{20}$/i.test(reference)) return null;
  const cookie = (await cookies()).toString();
  const response = await fetch(
    catalogueApiBase() + '/api/v1/orders/tracking?' + new URLSearchParams({ reference }),
    {
      headers: { Cookie: cookie },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    },
  ).catch(() => null);
  return response?.ok ? accountOrder((await response.json()) as CommerceOrder) : null;
}
