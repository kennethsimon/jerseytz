import 'server-only';
import {
  createServerJerseyTzApiClient,
  probeBackendReadiness,
  type ServerApiClientOptions,
} from '@jerseytz/api-client/server';

/**
 * Server-side typed API client adapter for `@jerseytz/storefront`.
 *
 * Phase 12.1 integration status:
 * Existing storefront catalogue, CMS, and checkout services remain backed by their
 * current transitional adapters so customer browsing and approved designs stay 100% intact.
 * Domain modules cut over to this client incrementally in Phases 12.2–12.7.
 */
export function createStorefrontServerApiClient(options?: ServerApiClientOptions) {
  return createServerJerseyTzApiClient(options);
}

export { probeBackendReadiness };
