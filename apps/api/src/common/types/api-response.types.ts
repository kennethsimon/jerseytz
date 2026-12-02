export const API_ERROR_CODES = [
  'VALIDATION_ERROR',
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'METHOD_NOT_ALLOWED',
  'CONFLICT',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'RATE_LIMIT_EXCEEDED',
  'DATABASE_UNAVAILABLE',
  'DEPENDENCY_UNAVAILABLE',
  'INTERNAL_SERVER_ERROR',
] as const;

export type BaseApiErrorCode = (typeof API_ERROR_CODES)[number];
export type ApiErrorCode = BaseApiErrorCode | (string & {});

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorEnvelope {
  statusCode: number;
  code: ApiErrorCode;
  message: string;
  details?: ApiErrorDetail[];
  requestId: string;
}

export interface ApiResourceEnvelope<T> {
  data: T;
}

export interface CursorPaginationMeta {
  nextCursor: string | null;
  hasNextPage: boolean;
  limit: number;
}

export interface CursorPaginatedEnvelope<T> {
  data: T[];
  pagination: CursorPaginationMeta;
}

export interface OffsetPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface OffsetPaginatedEnvelope<T> {
  data: T[];
  pagination: OffsetPaginationMeta;
}
