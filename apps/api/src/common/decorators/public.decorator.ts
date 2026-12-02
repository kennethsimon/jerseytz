import { SetMetadata } from '@nestjs/common';

/**
 * Marks an endpoint as intentionally public (unauthenticated).
 *
 * Security boundary note (Phase 12.1 -> Phase 12.2):
 * Production Staff & Customer authentication guards belong to Phase 12.2, where
 * default-deny global session guards will reject any route lacking `@Public()` or
 * an explicit `@AuthAudience('customer' | 'staff' | 'webhook')` contract.
 * No fake authentication guard is registered in Phase 12.1.
 */
export const IS_PUBLIC_ENDPOINT_KEY = 'jerseytz:isPublicEndpoint';
export const IS_PUBLIC_KEY = IS_PUBLIC_ENDPOINT_KEY;
export const PublicEndpoint = () => SetMetadata(IS_PUBLIC_ENDPOINT_KEY, true);
export const Public = PublicEndpoint;
