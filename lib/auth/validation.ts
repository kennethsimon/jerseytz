import { normalizeMobileMoneyPhone } from '../checkout/model';
import type { TanzanianPhone } from '../checkout/model';

export type AuthIdentifier = { kind: 'email'; value: string } | { kind: 'phone'; value: TanzanianPhone };
export const minimumPasswordLength = 15;
export const maximumPasswordLength = 128;
export const verificationCodeLength = 6;

// Use the storefront's Tanzanian mobile format; provider allocation is checked by the service.
export function parseIdentifier(input: string): AuthIdentifier | undefined {
  const value = input.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return { kind: 'email', value };
  const phone = normalizeMobileMoneyPhone(value);
  if (phone) return { kind: 'phone', value: phone };
}

export function passwordIssue(password: string) {
  const length = [...password].length;
  if (length < minimumPasswordLength) return `Use at least ${minimumPasswordLength} characters.`;
  if (length > maximumPasswordLength) return `Use ${maximumPasswordLength} characters or fewer.`;
}

export function matchingPasswordIssue(password: string, confirmation: string) {
  if (!confirmation) return 'Confirm your password.';
  if (password !== confirmation) return 'Your passwords must match.';
}

export function normalizeVerificationCode(value: string) {
  return value.replace(/[\s-]/g, '');
}
