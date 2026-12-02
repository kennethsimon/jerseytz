'use client';

export function readAdminBrowserCookie(name: string): string | undefined {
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

export function setAdminLoggedOutMarker(): void {
  if (typeof document === 'undefined') return;
  document.cookie = 'jtz_admin_logged_out=1; Path=/; Max-Age=86400; SameSite=Strict';
}

export function clearAdminLoggedOutMarker(): void {
  if (typeof document === 'undefined') return;
  document.cookie = 'jtz_admin_logged_out=; Path=/; Max-Age=0; SameSite=Strict';
}

export interface StaffApiCallResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  errorCode?: string;
  errorMessage?: string;
}

export async function callStaffApi<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    csrfTokenOverride?: string;
    idempotencyKey?: string;
  },
): Promise<StaffApiCallResult<T>> {
  const method = options?.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options?.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (method !== 'GET') {
    const csrf = options?.csrfTokenOverride ?? readAdminBrowserCookie('jtz_staff_csrf');
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }

  try {
    const res = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });

    if (res.status === 204) {
      return { ok: true, status: 204 };
    }

    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok) {
      return { ok: true, status: res.status, data: json as T };
    }

    return {
      ok: false,
      status: res.status,
      errorCode: typeof json?.code === 'string' ? json.code : 'ERROR',
      errorMessage:
        typeof json?.message === 'string'
          ? json.message
          : 'Unable to complete administrative action.',
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      errorMessage: 'Unable to reach the JerseyTZ administrative API.',
    };
  }
}

export { safeAdminReturnPath } from './routes';
