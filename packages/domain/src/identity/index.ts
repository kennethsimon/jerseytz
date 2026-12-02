import type { TanzanianPhone } from '@jerseytz/contracts';
import { normalizeMobileMoneyPhone, normalizeTanzaniaPhone } from '../geography/index.ts';

export const CUSTOMER_MIN_PASSWORD_LENGTH = 15;
export const STAFF_MIN_PASSWORD_LENGTH = 15;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_PASSWORD_UTF8_BYTES = 512;

const EMAIL_PATTERN =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

const COMMON_WEAK_PASSWORDS = new Set([
  'passwordpassword',
  '123456789012345',
  '1234567890123456',
  'qwertyuiopasdfg',
  'jerseytzjerseytz',
  'aaaaaaaaaaaaaaaa',
  '000000000000000',
]);

export function normalizeEmailAddress(input: string): string | undefined {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) return undefined;
  const [localPart, domainPart, ...extra] = trimmed.split('@');
  if (!localPart || !domainPart || extra.length > 0) return undefined;
  if (
    localPart.length > 64 ||
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    localPart.includes('..')
  ) {
    return undefined;
  }
  if (!EMAIL_PATTERN.test(trimmed)) return undefined;
  return trimmed;
}

export type ParsedLoginIdentifier =
  { kind: 'email'; normalized: string } | { kind: 'phone'; normalized: TanzanianPhone };

/**
 * Parses and normalizes either an email address or a Tanzania mobile/telephone number
 * (`0712345678`, `255712345678`, `+255712345678` -> `+255712345678`).
 */
export function parseNormalizedIdentifier(
  input: string,
  options?: { mobileOnly?: boolean },
): ParsedLoginIdentifier | undefined {
  const raw = input.trim();
  if (!raw) return undefined;
  if (raw.includes('@')) {
    const email = normalizeEmailAddress(raw);
    return email ? { kind: 'email', normalized: email } : undefined;
  }
  const phone = options?.mobileOnly ? normalizeMobileMoneyPhone(raw) : normalizeTanzaniaPhone(raw);
  return phone ? { kind: 'phone', normalized: phone } : undefined;
}

export type PasswordValidationResult =
  | { valid: true }
  | { valid: false; code: 'TOO_SHORT' | 'TOO_LONG' | 'WEAK_COMMON'; message: string };

/**
 * Validates passphrases without arbitrary composition rules or silent truncation:
 * - Enforces minimum Unicode codepoint length (default 15, matching storefront UX).
 * - Enforces maximum codepoint length (128) and UTF-8 byte ceiling (512 bytes) against hash DoS.
 * - Rejects trivial repeated-character or known weak placeholder strings offline.
 */
export function validatePasswordStrength(
  password: string,
  minLength = CUSTOMER_MIN_PASSWORD_LENGTH,
  maxLength = MAX_PASSWORD_LENGTH,
): PasswordValidationResult {
  const codepoints = [...password];
  if (codepoints.length < minLength) {
    return {
      valid: false,
      code: 'TOO_SHORT',
      message: `Use at least ${minLength} characters.`,
    };
  }
  if (codepoints.length > maxLength) {
    return {
      valid: false,
      code: 'TOO_LONG',
      message: `Use ${maxLength} characters or fewer.`,
    };
  }
  const byteLength = new TextEncoder().encode(password).byteLength;
  if (byteLength > MAX_PASSWORD_UTF8_BYTES) {
    return {
      valid: false,
      code: 'TOO_LONG',
      message: `Use ${maxLength} characters or fewer.`,
    };
  }
  const normalizedLower = password.trim().toLowerCase();
  const uniqueChars = new Set(codepoints);
  if (COMMON_WEAK_PASSWORDS.has(normalizedLower) || uniqueChars.size < 4) {
    return {
      valid: false,
      code: 'WEAK_COMMON',
      message: 'Choose a less predictable passphrase.',
    };
  }
  return { valid: true };
}

/**
 *Evaluates customer resource ownership strictly against the authenticated session's customer ID.
 */
export function isCustomerResourceOwner(
  authenticatedCustomerId: string,
  resourceCustomerId: string | null | undefined,
): boolean {
  if (!authenticatedCustomerId || !resourceCustomerId) return false;
  return authenticatedCustomerId === resourceCustomerId;
}
