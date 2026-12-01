import 'server-only';
import {
  createServerJerseyTzApiClient,
  probeBackendReadiness,
  type ServerApiClientOptions,
} from '@jerseytz/api-client/server';

/**
 * Server-side typed API client adapter for `@jerseytz/admin`.
 *
 * Phase 12.1 integration status:
 * Existing administrative repositories remain active in local development preview,
 * and production administrative access remains strictly fail-closed until Staff IAM
 * (`jtz_staff_sid` + MFA + RBAC guards) lands in Phase 12.2.
 * Never display backend connectivity as "connected" unless `probeBackendReadiness()` returns `connected: true`.
 */
export function createAdminServerApiClient(options?: ServerApiClientOptions) {
  return createServerJerseyTzApiClient(options);
}

export { probeBackendReadiness };
