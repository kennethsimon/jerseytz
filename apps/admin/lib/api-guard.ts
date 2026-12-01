import 'server-only';
import { isAdminPreviewEnabled, isSameOriginRequest } from '@jerseytz/config';
import {
  assertPlainObject,
  isPlainObject,
  PayloadValidationError,
  type GranularPermission,
} from '@jerseytz/contracts';
import { canStaffAccessLocation } from './settings/model';
import { resolveActiveStaffContext, type ResolvedStaffSessionContext } from './settings/server';

export { isSameOriginRequest };

export type StaffApiGuardResult =
  | { ok: true; ctx: ResolvedStaffSessionContext }
  | { ok: false; response: Response };

/**
 * Enforces development-preview fail-closed gating, granular staff RBAC permissions,
 * and optional warehouse/store location scoping at the Admin API handler boundary.
 *
 * Security boundary note:
 * In Phase 12.0 development preview, active staff context is resolved from the preview cookie.
 * Production staff authentication, Argon2id credentials, and TOTP MFA belong to Phase 12.2.
 */
export async function authorizeStaffApi(
  requiredAnyOf: readonly GranularPermission[],
  options?: { locationIds?: readonly (string | undefined | null)[] },
): Promise<StaffApiGuardResult> {
  if (!isAdminPreviewEnabled()) {
    return { ok: false, response: new Response('Not Found', { status: 404 }) };
  }
  const ctx = await resolveActiveStaffContext();

  const permitted = requiredAnyOf.some(perm => ctx.permissionsSet.has(perm));
  if (!permitted) {
    return {
      ok: false,
      response: Response.json(
        {
          error: `Insufficient permission. Required: ${requiredAnyOf.join(' or ')}.`,
          code: 'FORBIDDEN',
        },
        { status: 403 },
      ),
    };
  }

  for (const locId of options?.locationIds ?? []) {
    if (locId && typeof locId === 'string' && locId.trim()) {
      if (!canStaffAccessLocation(ctx.member, ctx.settings.roles, locId.trim())) {
        return {
          ok: false,
          response: Response.json(
            {
              error: `Location access denied for location "${locId.trim()}".`,
              code: 'FORBIDDEN',
            },
            { status: 403 },
          ),
        };
      }
    }
  }

  return { ok: true, ctx };
}

export type ParsedAdminMutationEnvelope = {
  action: string;
  revision: number;
  payload: Record<string, unknown>;
};

export function parseAdminMutationEnvelope(rawText: string): ParsedAdminMutationEnvelope {
  let decoded: unknown;
  try {
    decoded = JSON.parse(rawText);
  } catch {
    throw new PayloadValidationError('Invalid JSON request body.');
  }
  const obj = assertPlainObject(decoded, 'Request body');
  if (typeof obj.action !== 'string' || !obj.action.trim()) {
    throw new PayloadValidationError('Missing required string field "action".', 'action');
  }
  const revision = obj.revision === undefined ? 0 : obj.revision;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) {
    throw new PayloadValidationError('Field "revision" must be a non-negative integer.', 'revision');
  }
  const payload = obj.payload === undefined ? {} : isPlainObject(obj.payload) ? obj.payload : null;
  if (payload === null) {
    throw new PayloadValidationError('Field "payload" must be a JSON object when provided.', 'payload');
  }
  return {
    action: obj.action.trim(),
    revision,
    payload,
  };
}
