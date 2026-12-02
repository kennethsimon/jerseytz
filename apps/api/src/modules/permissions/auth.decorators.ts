import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { GranularPermission } from '@jerseytz/domain';
import type { ActiveCustomerContext } from '../sessions/customer-session.service.js';
import type {
  ResolvedAuthenticatedStaff,
  ResolvedPreauthStaff,
} from '../sessions/staff-session.service.js';

export const AUTH_POLICY_KEY = 'jerseytz:auth_policy';
export const LOCATION_PARAM_KEY = 'jerseytz:location_param';

export type EndpointAuthPolicy =
  | { kind: 'customer' }
  | { kind: 'staff_preauth_or_full' }
  | { kind: 'staff_authenticated_only' }
  | {
      kind: 'staff_permissions';
      allOf?: readonly GranularPermission[];
      anyOf?: readonly GranularPermission[];
    };

export const CustomerAuthenticated = () =>
  SetMetadata(AUTH_POLICY_KEY, { kind: 'customer' } satisfies EndpointAuthPolicy);

export const StaffPreauthOrFull = () =>
  SetMetadata(AUTH_POLICY_KEY, { kind: 'staff_preauth_or_full' } satisfies EndpointAuthPolicy);

export const StaffAuthenticatedOnly = () =>
  SetMetadata(AUTH_POLICY_KEY, { kind: 'staff_authenticated_only' } satisfies EndpointAuthPolicy);

/**
 * Requires ALL listed granular permissions (AND semantics).
 * Passing zero permissions is rejected at runtime (default-deny).
 */
export const RequirePermissions = (...allOf: GranularPermission[]) =>
  SetMetadata(AUTH_POLICY_KEY, {
    kind: 'staff_permissions',
    allOf,
  } satisfies EndpointAuthPolicy);

/**
 * Requires AT LEAST ONE of the listed granular permissions (OR semantics).
 * Passing zero permissions is rejected at runtime (default-deny).
 */
export const RequireAnyPermission = (...anyOf: GranularPermission[]) =>
  SetMetadata(AUTH_POLICY_KEY, {
    kind: 'staff_permissions',
    anyOf,
  } satisfies EndpointAuthPolicy);

export const RequireLocationScope = (paramOrQueryKey = 'locationCode') =>
  SetMetadata(LOCATION_PARAM_KEY, paramOrQueryKey);

export interface AuthenticatedExpressRequest {
  customerAuth?: ActiveCustomerContext;
  staffAuth?: ResolvedAuthenticatedStaff;
  staffPreauth?: ResolvedPreauthStaff;
}

export const CurrentCustomer = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ActiveCustomerContext => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedExpressRequest>();
    if (!req.customerAuth) {
      throw new Error('CurrentCustomer decorator used without @CustomerAuthenticated() policy.');
    }
    return req.customerAuth;
  },
);

export const CurrentStaff = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ResolvedAuthenticatedStaff => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedExpressRequest>();
    if (!req.staffAuth) {
      throw new Error('CurrentStaff decorator used without staff authentication policy.');
    }
    return req.staffAuth;
  },
);
