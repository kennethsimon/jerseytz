import 'server-only';
import type { GranularPermission } from '../settings/permissions';
import { readBackendStaffAuthStage } from '../settings/server';

export async function readCommerceAdmin<T>(
  path: string,
): Promise<
  { live: false } | { live: true; value?: T; error?: string; permissions?: GranularPermission[] }
> {
  const session = await readBackendStaffAuthStage();
  if (session.stage !== 'full') return { live: false };
  const base = (
    process.env.INTERNAL_API_BASE_URL ||
    process.env.JERSEYTZ_API_URL ||
    'http://127.0.0.1:3002'
  ).replace(/\/$/, '');
  try {
    const response = await fetch(base + '/api/v1/admin/' + path, {
      headers: { Cookie: session.cookieHeader },
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    if (response.status === 404) return { live: true };
    if (response.ok)
      return {
        live: true,
        value: (await response.json()) as T,
        permissions: session.staff.permissions,
      };
    return {
      live: true,
      error:
        response.status === 403
          ? 'Your role does not have access to this workspace.'
          : 'The workspace is temporarily unavailable.',
    };
  } catch {
    return { live: true, error: 'The workspace is temporarily unavailable.' };
  }
}
