export const currency = 'TZS' as const;
export type CurrencyCode = typeof currency;

export const STORE_TIMEZONE = 'Africa/Dar_es_Salaam' as const;
export const EAT_OFFSET = '+03:00' as const;

export const locales = {
  en: { label: 'English', format: 'en-TZ' },
  sw: { label: 'Kiswahili', format: 'sw-TZ' },
} as const;

export const defaultLocale = 'en' as const;
export type SupportedLocale = keyof typeof locales;

export type CursorPaginationMeta = {
  nextCursor: string | null;
  total?: number;
  limit: number;
};

export type PaginatedResponse<T> = {
  data: readonly T[];
  meta: CursorPaginationMeta;
};

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'INVENTORY_INSUFFICIENT_STOCK'
  | 'DISCOUNT_REJECTED'
  | 'MAINTENANCE_PAUSED'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export type ApiErrorDetail = {
  field?: string;
  message: string;
};

export type ApiErrorResponse = {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: readonly ApiErrorDetail[];
    requestId?: string;
  };
};

export class PayloadValidationError extends Error {
  readonly status = 400;
  readonly field?: string;

  constructor(message: string, field?: string) {
    super(message);
    this.name = 'PayloadValidationError';
    this.field = field;
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function assertPlainObject(
  value: unknown,
  label = 'Request payload',
): Record<string, unknown> {
  if (!isPlainObject(value)) {
    throw new PayloadValidationError(`${label} must be a JSON object.`);
  }
  return value;
}

export function readRequiredString(
  record: Record<string, unknown>,
  key: string,
  maxLength = 1000,
): string {
  const raw = record[key];
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new PayloadValidationError(`Field "${key}" is required.`, key);
  }
  const trimmed = raw.trim();
  if (trimmed.length > maxLength) {
    throw new PayloadValidationError(`Field "${key}" exceeds maximum length of ${maxLength}.`, key);
  }
  return trimmed;
}

export function readOptionalString(
  record: Record<string, unknown>,
  key: string,
  fallback = '',
  maxLength = 4000,
): string {
  const raw = record[key];
  if (raw === undefined || raw === null) return fallback;
  if (typeof raw !== 'string') {
    throw new PayloadValidationError(`Field "${key}" must be a string.`, key);
  }
  if (raw.length > maxLength) {
    throw new PayloadValidationError(`Field "${key}" exceeds maximum length of ${maxLength}.`, key);
  }
  return raw;
}

export function readOptionalNullableString(
  record: Record<string, unknown>,
  key: string,
  maxLength = 4000,
): string | null {
  const raw = record[key];
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') {
    throw new PayloadValidationError(`Field "${key}" must be a string or null.`, key);
  }
  if (raw.length > maxLength) {
    throw new PayloadValidationError(`Field "${key}" exceeds maximum length of ${maxLength}.`, key);
  }
  return raw;
}

export function readBoolean(
  record: Record<string, unknown>,
  key: string,
  fallback?: boolean,
): boolean {
  const raw = record[key];
  if (raw === undefined && fallback !== undefined) return fallback;
  if (typeof raw !== 'boolean') {
    throw new PayloadValidationError(`Field "${key}" must be a boolean.`, key);
  }
  return raw;
}

export function readSafeInteger(
  record: Record<string, unknown>,
  key: string,
  options: { min?: number; max?: number; fallback?: number } = {},
): number {
  const raw = record[key];
  if (raw === undefined && options.fallback !== undefined) return options.fallback;
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw)) {
    throw new PayloadValidationError(`Field "${key}" must be a whole integer.`, key);
  }
  if (options.min !== undefined && raw < options.min) {
    throw new PayloadValidationError(`Field "${key}" must be at least ${options.min}.`, key);
  }
  if (options.max !== undefined && raw > options.max) {
    throw new PayloadValidationError(`Field "${key}" must be at most ${options.max}.`, key);
  }
  return raw;
}

export function readStringArray(
  record: Record<string, unknown>,
  key: string,
  maxItems = 200,
): string[] {
  const raw = record[key];
  if (raw === undefined) return [];
  if (
    !Array.isArray(raw) ||
    raw.length > maxItems ||
    !raw.every(item => typeof item === 'string')
  ) {
    throw new PayloadValidationError(`Field "${key}" must be an array of strings.`, key);
  }
  return raw;
}
