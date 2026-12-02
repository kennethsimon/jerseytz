'use client';

export function readBrowserCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  for (const part of document.cookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return part.slice(eq + 1).trim();
      }
    }
  }
  return undefined;
}

export interface StorefrontApiCallResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  errorCode?: string;
  errorMessage?: string;
  details?: ReadonlyArray<{ field?: string; message: string }>;
}

/**
 * Executes a same-origin BFF `/api/v1/*` request with `credentials: 'same-origin'`
 * and automatic `X-CSRF-Token` attachment from `jtz_cust_csrf` on mutations.
 * Never persists tokens in localStorage or sessionStorage.
 */
export async function callCustomerApi<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    csrfTokenOverride?: string;
  },
): Promise<StorefrontApiCallResult<T>> {
  const method = options?.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (method !== 'GET') {
    const csrf = options?.csrfTokenOverride ?? readBrowserCookie('jtz_cust_csrf');
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }

  try {
    const response = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });

    if (response.status === 204) {
      return { ok: true, status: 204 };
    }

    const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (response.ok) {
      return { ok: true, status: response.status, data: json as T };
    }

    return {
      ok: false,
      status: response.status,
      errorCode: typeof json?.code === 'string' ? json.code : 'UNKNOWN_ERROR',
      errorMessage:
        typeof json?.message === 'string'
          ? json.message
          : 'Unable to complete your request right now.',
      details: Array.isArray(json?.details)
        ? (json.details as Array<{ field?: string; message: string }>)
        : undefined,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      errorMessage: 'Unable to reach JerseyTZ right now. Check your connection and try again.',
    };
  }
}
