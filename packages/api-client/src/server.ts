import type { Client, Middleware } from 'openapi-fetch';
import {
  createJerseyTzApiClient,
  DEFAULT_API_TIMEOUT_MS,
  normalizeApiBaseUrl,
  type paths,
} from './index.js';

export interface ServerApiClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  correlationId?: string;
  /**
   * Reserved for Phase 12.2+ server-side forwarding of HttpOnly customer (`jtz_cust_sid`)
   * or staff (`jtz_staff_sid`) session cookies from Next.js Server Components / Route Handlers.
   */
  forwardedCookieHeader?: string;
  fetchImpl?: typeof globalThis.fetch;
}

export function resolveServerApiBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return normalizeApiBaseUrl(
    env.JERSEYTZ_API_URL || env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:3002',
  );
}

export function createServerJerseyTzApiClient(options: ServerApiClientOptions = {}): Client<paths> {
  const client = createJerseyTzApiClient({
    baseUrl: options.baseUrl ?? resolveServerApiBaseUrl(),
    timeoutMs: options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS,
    credentials: 'omit',
    correlationId: options.correlationId,
    fetchImpl: options.fetchImpl,
  });

  if (options.forwardedCookieHeader) {
    const cookieHeader = options.forwardedCookieHeader;
    const cookieMiddleware: Middleware = {
      async onRequest({ request }) {
        request.headers.set('Cookie', cookieHeader);
        return request;
      },
    };
    client.use(cookieMiddleware);
  }

  return client;
}

export interface BackendConnectivityProbeResult {
  connected: boolean;
  statusCode: number | null;
  checkedAt: string;
}

/**
 * Performs a real HTTP readiness check against `GET /api/v1/health/ready`.
 * Returns `connected: true` strictly when PostgreSQL and Redis readiness probes pass (`HTTP 200`).
 */
export async function probeBackendReadiness(
  options: { baseUrl?: string; timeoutMs?: number; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<BackendConnectivityProbeResult> {
  const client = createServerJerseyTzApiClient({
    baseUrl: options.baseUrl,
    timeoutMs: options.timeoutMs ?? 2500,
    fetchImpl: options.fetchImpl,
  });

  try {
    const { response } = await client.GET('/api/v1/health/ready');
    return {
      connected: response.status === 200,
      statusCode: response.status,
      checkedAt: new Date().toISOString(),
    };
  } catch {
    return {
      connected: false,
      statusCode: null,
      checkedAt: new Date().toISOString(),
    };
  }
}
