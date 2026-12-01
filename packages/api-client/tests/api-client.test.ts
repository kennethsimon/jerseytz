import { describe, expect, it } from 'vitest';
import {
  createJerseyTzApiClient,
  JerseyTzApiError,
  normalizeApiBaseUrl,
  toJerseyTzApiError,
} from '../src/index.js';
import { createServerJerseyTzApiClient, probeBackendReadiness } from '../src/server.js';

describe('@jerseytz/api-client', () => {
  it('normalizes API base URLs and rejects unsupported protocols', () => {
    expect(normalizeApiBaseUrl('http://127.0.0.1:3002/')).toBe('http://127.0.0.1:3002');
    expect(() => normalizeApiBaseUrl('ftp://127.0.0.1:3002')).toThrow(
      /Invalid API base URL protocol/,
    );
  });

  it('propagates correlation headers, parses typed /api/v1/system/info responses, and forwards server cookies cleanly', async () => {
    const capturedHeaders: Record<string, string> = {};
    const mockFetch: typeof globalThis.fetch = async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      req.headers.forEach((value, key) => {
        capturedHeaders[key.toLowerCase()] = value;
      });
      return new Response(
        JSON.stringify({
          data: {
            name: 'JerseyTZ API',
            apiVersion: '1',
            currency: 'TZS',
            timezone: 'Africa/Dar_es_Salaam',
          },
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'x-request-id': 'req_test_correlation_01',
          },
        },
      );
    };

    const client = createServerJerseyTzApiClient({
      baseUrl: 'http://127.0.0.1:3002',
      correlationId: 'req_test_correlation_01',
      forwardedCookieHeader: 'jtz_staff_sid=preview_token',
      fetchImpl: mockFetch,
    });

    const { data, response } = await client.GET('/api/v1/system/info');
    expect(response.status).toBe(200);
    expect(data?.data).toEqual({
      name: 'JerseyTZ API',
      apiVersion: '1',
      currency: 'TZS',
      timezone: 'Africa/Dar_es_Salaam',
    });
    expect(capturedHeaders['x-request-id']).toBe('req_test_correlation_01');
    expect(capturedHeaders['cookie']).toBe('jtz_staff_sid=preview_token');
  });

  it('supports caller request cancellation via AbortController without retrying failed requests', async () => {
    let callCount = 0;
    const controller = new AbortController();
    controller.abort();

    const mockFetch: typeof globalThis.fetch = async (input, init) => {
      callCount += 1;
      const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      if (signal?.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }
      return new Response('{}', { status: 200 });
    };

    const client = createJerseyTzApiClient({
      baseUrl: 'http://127.0.0.1:3002',
      fetchImpl: mockFetch,
    });

    await expect(client.GET('/api/v1/health/live', { signal: controller.signal })).rejects.toThrow(
      /aborted/i,
    );
    expect(callCount).toBe(1);
  });

  it('maps standardized error envelopes into JerseyTzApiError classifications and probes readiness honestly', async () => {
    const err = toJerseyTzApiError({
      statusCode: 429,
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests.',
      requestId: 'req_429_test',
    });
    expect(err).toBeInstanceOf(JerseyTzApiError);
    expect(err.isRateLimited()).toBe(true);
    expect(err.isAuthenticationFailure()).toBe(false);

    const healthyProbe = await probeBackendReadiness({
      baseUrl: 'http://127.0.0.1:3002',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            status: 'ok',
            details: { database: { status: 'up' }, redis: { status: 'up' } },
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        ),
    });
    expect(healthyProbe.connected).toBe(true);
    expect(healthyProbe.statusCode).toBe(200);

    const unhealthyProbe = await probeBackendReadiness({
      baseUrl: 'http://127.0.0.1:3002',
      fetchImpl: async () =>
        new Response(JSON.stringify({ status: 'error' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        }),
    });
    expect(unhealthyProbe.connected).toBe(false);
    expect(unhealthyProbe.statusCode).toBe(503);
  });
});
