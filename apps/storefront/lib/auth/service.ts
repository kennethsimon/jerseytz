import 'server-only';
import type { BagItem } from '../bag';
import type { TanzanianPhone } from '../checkout/model';
import type { AuthIdentifier } from './validation';

export type CustomerIdentity = Readonly<{ id: string; firstName: string; lastName: string; email?: string; phone?: TanzanianPhone }>;
export type AuthSession = Readonly<{ customer: CustomerIdentity; expiresAt: string }>;
export type SignInRequest = { identifier: AuthIdentifier; password: string };
export type RegistrationRequest = {
  firstName: string; lastName: string; email: string; phone: TanzanianPhone; password: string;
  acceptedPolicies: { termsVersion: string; privacyVersion: string }; marketingConsent: boolean;
};
export type VerificationRequest = { code: string };
export type PasswordRecoveryRequest = { identifier: AuthIdentifier };
export type PasswordResetRequest = { password: string };
export type AuthError =
  | { code: 'invalid-credentials' | 'verification-required' | 'invalid-code' | 'expired-code' | 'invalid-recovery' | 'expired-recovery' | 'network' | 'unavailable' }
  | { code: 'rate-limited'; retryAt?: string };
export type AuthResult<T> = { ok: true; value: T } | { ok: false; error: AuthError };
export type VerificationChallenge = Readonly<{
  purpose: 'registration' | 'phone' | 'email' | 'recovery'; maskedDestination: string; expiresAt?: string; resendAt?: string;
}>;
export type RecoverySession = Readonly<{ status: 'verified'; expiresAt: string } | { status: 'invalid' | 'expired' }>;

// Bind challenges and recovery grants to server-verified sessions. Use secure,
// HttpOnly cookies, origin/CSRF checks, rate limits, and provider-side password
// hashing. Public recovery responses must not reveal account existence.
export interface AuthenticationService {
  readSession(): Promise<AuthSession | null>;
  signIn(request: SignInRequest): Promise<AuthResult<AuthSession>>;
  register(request: RegistrationRequest): Promise<AuthResult<VerificationChallenge>>;
  readChallenge(): Promise<VerificationChallenge | null>;
  verify(request: VerificationRequest): Promise<AuthResult<AuthSession | RecoverySession>>;
  resendVerification(): Promise<AuthResult<VerificationChallenge>>;
  requestRecovery(request: PasswordRecoveryRequest): Promise<AuthResult<void>>;
  readRecoverySession(): Promise<RecoverySession>;
  resetPassword(request: PasswordResetRequest): Promise<AuthResult<void>>;
  beginSocialSignIn?(provider: 'google' | 'apple'): Promise<AuthResult<{ authorizationUrl: string }>>;
}

export interface GuestShoppingMerge {
  // Apply once to the server-verified customer. Revalidate bag quantities and prices.
  merge(session: AuthSession, state: {
    idempotencyKey: string; bag: readonly BagItem[]; wishlist: readonly string[];
    checkoutLocation?: { region: string; district: string; ward?: string };
  }): Promise<void>;
}

const service: AuthenticationService | undefined = undefined;

export function readVerificationChallenge(adapter = service) {
  return adapter?.readChallenge() ?? null;
}

export function readRecoverySession(adapter = service): Promise<RecoverySession> | RecoverySession {
  return adapter?.readRecoverySession() ?? { status: 'invalid' };
}

export async function readCustomerSession(adapter: AuthenticationService | undefined = service): Promise<AuthSession | null> {
  const session = await adapter?.readSession();
  return session && Date.parse(session.expiresAt) > Date.now() ? session : null;
}
