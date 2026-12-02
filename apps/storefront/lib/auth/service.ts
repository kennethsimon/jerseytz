import 'server-only';
import { cookies } from 'next/headers';
import type { BagItem } from '../bag';
import type { TanzanianPhone } from '../checkout/model';
import type { AuthIdentifier } from './validation';

export type CustomerIdentity = Readonly<{
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: TanzanianPhone;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}>;
export type AuthSession = Readonly<{
  customer: CustomerIdentity;
  expiresAt: string;
  csrfToken?: string;
}>;
export type SignInRequest = { identifier: AuthIdentifier; password: string };
export type RegistrationRequest = {
  firstName: string;
  lastName: string;
  email: string;
  phone: TanzanianPhone;
  password: string;
  acceptedPolicies: { termsVersion: string; privacyVersion: string };
  marketingConsent: boolean;
};
export type VerificationRequest = { code: string };
export type PasswordRecoveryRequest = { identifier: AuthIdentifier };
export type PasswordResetRequest = { password: string };
export type AuthError =
  | {
      code:
        | 'invalid-credentials'
        | 'verification-required'
        | 'invalid-code'
        | 'expired-code'
        | 'invalid-recovery'
        | 'expired-recovery'
        | 'network'
        | 'unavailable';
    }
  | { code: 'rate-limited'; retryAt?: string };
export type AuthResult<T> = { ok: true; value: T } | { ok: false; error: AuthError };
export type VerificationChallenge = Readonly<{
  purpose: 'registration' | 'phone' | 'email' | 'recovery';
  maskedDestination: string;
  expiresAt?: string;
  resendAt?: string;
}>;
export type RecoverySession = Readonly<
  { status: 'verified'; expiresAt: string } | { status: 'invalid' | 'expired' }
>;

export interface AuthenticationService {
  readSession(): Promise<AuthSession | null>;
  readChallenge(): Promise<VerificationChallenge | null>;
  readRecoverySession(token?: string): Promise<RecoverySession>;
}

export interface GuestShoppingMerge {
  merge(
    session: AuthSession,
    state: {
      idempotencyKey: string;
      bag: readonly BagItem[];
      wishlist: readonly string[];
      checkoutLocation?: { region: string; district: string; ward?: string };
    },
  ): Promise<void>;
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

const httpAuthenticationService: AuthenticationService = {
  async readSession(): Promise<AuthSession | null> {
    const cookieHeader = await serializeRequestCookieHeader();
    if (!cookieHeader.includes('jtz_cust_sid=')) return null;
    try {
      const res = await fetch(`${resolveUpstreamBaseUrl()}/api/v1/auth/customer/me`, {
        headers: { Accept: 'application/json', Cookie: cookieHeader },
        cache: 'no-store',
        signal: AbortSignal.timeout(4_000),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as {
        customer: {
          id: string;
          firstName: string;
          lastName: string;
          email: string | null;
          phone: string | null;
          emailVerified: boolean;
          phoneVerified: boolean;
        };
        expiresAt: string;
        csrfToken: string;
      };
      return {
        customer: {
          id: body.customer.id,
          firstName: body.customer.firstName,
          lastName: body.customer.lastName,
          email: body.customer.email ?? undefined,
          phone: (body.customer.phone as TanzanianPhone | null) ?? undefined,
          emailVerified: body.customer.emailVerified,
          phoneVerified: body.customer.phoneVerified,
        },
        expiresAt: body.expiresAt,
        csrfToken: body.csrfToken,
      };
    } catch {
      return null;
    }
  },

  async readChallenge(): Promise<VerificationChallenge | null> {
    const cookieHeader = await serializeRequestCookieHeader();
    if (!cookieHeader.includes('jtz_cust_chal=')) return null;
    try {
      const res = await fetch(
        `${resolveUpstreamBaseUrl()}/api/v1/auth/customer/verification/challenge`,
        {
          headers: { Accept: 'application/json', Cookie: cookieHeader },
          cache: 'no-store',
          signal: AbortSignal.timeout(4_000),
        },
      );
      if (!res.ok) return null;
      const body = (await res.json()) as { challenge: VerificationChallenge | null };
      return body.challenge ?? null;
    } catch {
      return null;
    }
  },

  async readRecoverySession(token?: string): Promise<RecoverySession> {
    const cookieHeader = await serializeRequestCookieHeader();
    if (!token && !cookieHeader.includes('jtz_cust_rec=')) {
      return { status: 'invalid' };
    }
    try {
      const qs = token ? `?token=${encodeURIComponent(token)}` : '';
      const res = await fetch(
        `${resolveUpstreamBaseUrl()}/api/v1/auth/customer/password/recovery-session${qs}`,
        {
          headers: { Accept: 'application/json', Cookie: cookieHeader },
          cache: 'no-store',
          signal: AbortSignal.timeout(4_000),
        },
      );
      if (!res.ok) return { status: 'invalid' };
      const body = (await res.json()) as {
        status: 'verified' | 'expired' | 'invalid';
        expiresAt?: string;
      };
      if (body.status === 'verified' && body.expiresAt) {
        return { status: 'verified', expiresAt: body.expiresAt };
      }
      return { status: body.status === 'expired' ? 'expired' : 'invalid' };
    } catch {
      return { status: 'invalid' };
    }
  },
};

export function readVerificationChallenge(adapter = httpAuthenticationService) {
  return adapter.readChallenge();
}

export function readRecoverySession(
  token?: string,
  adapter = httpAuthenticationService,
): Promise<RecoverySession> {
  return adapter.readRecoverySession(token);
}

export async function readCustomerSession(
  adapter: AuthenticationService = httpAuthenticationService,
): Promise<AuthSession | null> {
  const session = await adapter.readSession();
  return session && Date.parse(session.expiresAt) > Date.now() ? session : null;
}
