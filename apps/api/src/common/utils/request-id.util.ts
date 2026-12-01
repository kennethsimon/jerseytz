import { randomUUID } from 'node:crypto';

export const REQUEST_ID_HEADER = 'x-request-id';
export const REQUEST_ID_RESPONSE_HEADER = 'X-Request-Id';

/**
 * Accepts externally supplied request correlation IDs only when they consist strictly
 * of safe ASCII token characters (alphanumeric, hyphen, underscore, dot) between 8 and 128 chars.
 * Rejects newlines, control characters, spaces, and oversized headers to prevent log injection.
 */
const SAFE_REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,128}$/;

export function resolveSafeRequestId(incomingHeader: string | string[] | undefined): string {
  const candidate = Array.isArray(incomingHeader) ? incomingHeader[0] : incomingHeader;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (SAFE_REQUEST_ID_PATTERN.test(trimmed)) {
      return trimmed;
    }
  }
  return `req_${randomUUID()}`;
}
