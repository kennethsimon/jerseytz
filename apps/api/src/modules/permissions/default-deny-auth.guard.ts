import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { evaluateLocationScopeAccess, satisfiesPermissionPolicy } from '@jerseytz/domain';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import { SecurityAuditService } from '../security-audit/security-audit.service.js';
import { CookieCsrfService } from '../sessions/cookie-csrf.service.js';
import { CustomerSessionService } from '../sessions/customer-session.service.js';
import { StaffSessionService } from '../sessions/staff-session.service.js';
import {
  AUTH_POLICY_KEY,
  type AuthenticatedExpressRequest,
  type EndpointAuthPolicy,
  LOCATION_PARAM_KEY,
} from './auth.decorators.js';

@Injectable()
export class DefaultDenyAuthorizationGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(CustomerSessionService) private readonly customerSessions: CustomerSessionService,
    @Inject(StaffSessionService) private readonly staffSessions: StaffSessionService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<Request & RequestWithCorrelation & AuthenticatedExpressRequest>();

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      this.cookies.assertOriginAllowed(req);
      return true;
    }

    const policy = this.reflector.getAllAndOverride<EndpointAuthPolicy | undefined>(
      AUTH_POLICY_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!policy) {
      // Fail closed: any route missing an explicit @Public() or auth policy is denied
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'ACCESS_POLICY_UNDECLARED',
        message: 'Access denied.',
      });
    }

    if (policy.kind === 'customer') {
      const customerCtx = await this.customerSessions.validateRequestSession(req);
      if (!customerCtx) {
        throw new ApplicationException({
          status: HttpStatus.UNAUTHORIZED,
          code: 'UNAUTHORIZED',
          message: 'Customer authentication required.',
        });
      }
      req.customerAuth = customerCtx;
      return true;
    }

    if (policy.kind === 'staff_preauth_or_full') {
      const preauth = await this.staffSessions.validatePreauthRequest(req);
      if (preauth) {
        req.staffPreauth = preauth;
        return true;
      }
      const full = await this.staffSessions.validateFullRequestSession(req);
      if (full) {
        req.staffAuth = full;
        return true;
      }
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'UNAUTHORIZED',
        message: 'Administrative authentication session required.',
      });
    }

    const staffCtx = await this.staffSessions.validateFullRequestSession(req);
    if (!staffCtx) {
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'UNAUTHORIZED',
        message: 'Administrative authentication required.',
      });
    }
    req.staffAuth = staffCtx;

    if (policy.kind === 'staff_permissions') {
      const permitted = satisfiesPermissionPolicy(staffCtx.staff.permissionsSet, {
        allOf: policy.allOf,
        anyOf: policy.anyOf,
      });
      if (!permitted) {
        await this.audit
          .record({
            eventType: 'authz.permission_denied',
            category: 'security',
            actorType: 'staff',
            actorStaffId: staffCtx.staff.id,
            actorLabel: staffCtx.staff.fullName,
            actorRoleLabel: staffCtx.staff.primaryRoleName,
            targetType: 'endpoint',
            targetId: `${req.method} ${req.path}`,
            targetLabel: `${req.method} ${req.path}`,
            description: `Denied ${req.method} ${req.path} due to missing required permissions.`,
            outcome: 'denied',
            reason: `Required allOf=[${(policy.allOf ?? []).join(',')}] anyOf=[${(policy.anyOf ?? []).join(',')}]`,
            requestId: req.correlationId ?? null,
            ipAddress: req.ip ?? null,
          })
          .catch(() => undefined);

        throw new ApplicationException({
          status: HttpStatus.FORBIDDEN,
          code: 'INSUFFICIENT_PERMISSIONS',
          message: 'You do not have permission to perform this administrative action.',
        });
      }
    }

    const locationKey = this.reflector.getAllAndOverride<string | undefined>(LOCATION_PARAM_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (locationKey) {
      const bodyObj =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const requestedLocation = String(
        req.params?.[locationKey] ?? req.query?.[locationKey] ?? bodyObj[locationKey] ?? '',
      ).trim();

      if (
        !requestedLocation ||
        !evaluateLocationScopeAccess(
          {
            mode: staffCtx.staff.locationScopeMode,
            assignedLocationIds: staffCtx.staff.assignedLocationCodes,
          },
          requestedLocation,
        )
      ) {
        await this.audit
          .record({
            eventType: 'authz.location_denied',
            category: 'security',
            actorType: 'staff',
            actorStaffId: staffCtx.staff.id,
            actorLabel: staffCtx.staff.fullName,
            actorRoleLabel: staffCtx.staff.primaryRoleName,
            targetType: 'location',
            targetId: requestedLocation || 'unspecified',
            targetLabel: requestedLocation || 'Unspecified location',
            description: `Denied location-scoped access on ${req.method} ${req.path}.`,
            outcome: 'denied',
            requestId: req.correlationId ?? null,
            ipAddress: req.ip ?? null,
          })
          .catch(() => undefined);

        throw new ApplicationException({
          status: HttpStatus.FORBIDDEN,
          code: 'LOCATION_SCOPE_DENIED',
          message: 'Your account is not authorized for the requested store or warehouse location.',
        });
      }
    }

    return true;
  }
}
