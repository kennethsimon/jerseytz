import createClient, { type Client, type Middleware } from 'openapi-fetch';
import type { components, paths } from './generated/openapi.js';

export type { components, paths };
export type ApiSchemas = components['schemas'];
export type ApiErrorResponse = components['schemas']['ApiErrorResponseDto'];
export type SystemInfoEnvelope = components['schemas']['SystemInfoEnvelopeDto'];
export type HealthSummaryResponse = components['schemas']['HealthSummaryResponseDto'];
export type LivenessResponse = components['schemas']['LivenessResponseDto'];
export type ReadinessResponse =
  paths['/api/v1/health/ready']['get']['responses'][200]['content']['application/json'];

export class JerseyTzApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details: ReadonlyArray<{ field?: string; message: string }>;
  readonly requestId?: string;

  constructor(options: {
    statusCode: number;
    code: string;
    message: string;
    details?: ReadonlyArray<{ field?: string; message: string }>;
    requestId?: string;
  }) {
    super(options.message);
    this.name = 'JerseyTzApiError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details ?? [];
    this.requestId = options.requestId;
  }

  isAuthenticationFailure(): boolean {
    return this.statusCode === 401 || this.code === 'UNAUTHORIZED';
  }

  isAuthorizationFailure(): boolean {
    return this.statusCode === 403 || this.code === 'FORBIDDEN';
  }

  isValidationFailure(): boolean {
    return this.statusCode === 400 && this.code === 'VALIDATION_ERROR';
  }

  isRateLimited(): boolean {
    return this.statusCode === 429 || this.code === 'RATE_LIMIT_EXCEEDED';
  }
}

export interface BrowserApiClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  credentials?: 'omit' | 'same-origin' | 'include';
  correlationId?: string;
  fetchImpl?: typeof globalThis.fetch;
}

export const DEFAULT_API_TIMEOUT_MS = 10_000;

export function normalizeApiBaseUrl(rawUrl?: string): string {
  const candidate = (rawUrl || 'http://127.0.0.1:3002').trim().replace(/\/+$/, '');
  const parsed = new URL(candidate);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid API base URL protocol "${parsed.protocol}".`);
  }
  return candidate;
}

function createTimeoutWrappedFetch(
  baseFetch: typeof globalThis.fetch,
  defaultTimeoutMs: number,
): typeof globalThis.fetch {
  return async (
    input: Parameters<typeof globalThis.fetch>[0],
    init?: Parameters<typeof globalThis.fetch>[1],
  ): Promise<Response> => {
    const timeoutSignal = AbortSignal.timeout(defaultTimeoutMs);
    const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const combinedSignal = callerSignal
      ? AbortSignal.any([callerSignal, timeoutSignal])
      : timeoutSignal;
    return baseFetch(input, { ...init, signal: combinedSignal });
  };
}

/**
 * Browser-safe and RSC-compatible typed OpenAPI client factory.
 * Never embeds server-only secrets or fake authentication headers, and never
 * automatically retries non-idempotent mutation methods (POST/PUT/PATCH/DELETE).
 */
export function createJerseyTzApiClient(options: BrowserApiClientOptions = {}): Client<paths> {
  const baseUrl = normalizeApiBaseUrl(options.baseUrl);
  const timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
  const baseFetch = options.fetchImpl ?? globalThis.fetch;

  const client = createClient<paths>({
    baseUrl,
    credentials: options.credentials ?? 'include',
    fetch: createTimeoutWrappedFetch(baseFetch, timeoutMs),
  });

  const correlationMiddleware: Middleware = {
    async onRequest({ request }) {
      request.headers.set('Accept', 'application/json');
      if (options.correlationId && !request.headers.has('X-Request-Id')) {
        request.headers.set('X-Request-Id', options.correlationId);
      }
      return request;
    },
  };

  client.use(correlationMiddleware);
  return client;
}

export function toJerseyTzApiError(
  errorBody: unknown,
  response?: Pick<Response, 'status' | 'headers'>,
): JerseyTzApiError {
  const headerReqId = response?.headers?.get('x-request-id') ?? undefined;
  if (errorBody && typeof errorBody === 'object') {
    const body = errorBody as Partial<ApiErrorResponse>;
    return new JerseyTzApiError({
      statusCode: typeof body.statusCode === 'number' ? body.statusCode : (response?.status ?? 500),
      code: typeof body.code === 'string' ? body.code : 'INTERNAL_SERVER_ERROR',
      message:
        typeof body.message === 'string' ? body.message : 'An unexpected API error occurred.',
      details: Array.isArray(body.details) ? body.details : [],
      requestId: typeof body.requestId === 'string' ? body.requestId : headerReqId,
    });
  }

  return new JerseyTzApiError({
    statusCode: response?.status ?? 500,
    code: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected API error occurred.',
    requestId: headerReqId,
  });
}
