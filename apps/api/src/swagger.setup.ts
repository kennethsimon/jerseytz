import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { ApiErrorResponseDto } from './common/dto/error-response.dto.js';
import {
  CursorPaginationMetaDto,
  CursorPaginationQueryDto,
  OffsetPaginationQueryDto,
} from './common/dto/pagination.dto.js';

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('JerseyTZ Platform API')
    .setDescription(
      [
        'Versioned REST API contract for the JerseyTZ e-commerce storefront and administrative platform (Tanzania, integer TZS).',
        '',
        '**Identity & Security Boundaries (Phase 12.2):**',
        '- **Customer Sessions (`jtz_cust_sid`):** Host-only `HttpOnly; SameSite=Lax` opaque session cookie + `X-CSRF-Token` header on mutations. Strictly isolated from administrative APIs.',
        '- **Staff Sessions (`jtz_staff_sid`):** Separate host-only `HttpOnly; SameSite=Strict` session cookie issued only after password + mandatory TOTP MFA verification + `X-CSRF-Token` header on mutations.',
        '- **Staff Pre-Auth (`jtz_staff_preauth`):** Restricted 10-minute MFA enrollment/challenge cookie; rejected (`403 MFA_VERIFICATION_REQUIRED`) on all `/api/v1/admin/*` endpoints.',
        '- **Default-Deny RBAC:** Every `/api/v1/admin/*` endpoint enforces explicit `@RequirePermissions(...)` / `@RequireAnyPermission(...)` and optional `@RequireLocationScope(...)` policies.',
      ].join('\n'),
    )
    .setVersion('1.2.0')
    .addTag('Health', 'Liveness, readiness, and safe dependency health probes')
    .addTag('System', 'Public non-sensitive platform metadata')
    .addTag(
      'Customer Authentication',
      'Customer registration, login, OTP verification, password recovery, and session lifecycle',
    )
    .addTag(
      'Customer Account & Security',
      'Ownership-scoped customer profile, preferences, delivery addresses, and device sessions',
    )
    .addTag(
      'Staff Authentication & MFA',
      'Dedicated staff login, TOTP MFA enrollment/challenges, recovery codes, and invitation onboarding',
    )
    .addTag(
      'Admin Staff, Invitations & Security',
      'Staff directory, invitations, status management, session revocation, MFA resets, and security policy',
    )
    .addTag(
      'Admin Roles & Permissions',
      'System role templates, custom roles, 88-permission registry, and delegation-checked assignments',
    )
    .addTag('Admin Security Audit', 'Append-only redacted security and administrative audit events')
    .addCookieAuth(
      'jtz_cust_sid',
      {
        type: 'apiKey',
        in: 'cookie',
        description:
          'Customer opaque session cookie (`HttpOnly; SameSite=Lax`). Pair mutations with `X-CSRF-Token`.',
      },
      'customerSessionCookie',
    )
    .addCookieAuth(
      'jtz_staff_sid',
      {
        type: 'apiKey',
        in: 'cookie',
        description:
          'Authenticated staff session cookie (`HttpOnly; SameSite=Strict` + MFA verified). Pair mutations with `X-CSRF-Token`.',
      },
      'staffSessionCookie',
    )
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'X-CSRF-Token',
        description:
          'Session-bound or double-submit CSRF token required on cookie-authenticated mutations.',
      },
      'csrfHeader',
    )
    .build();

  return SwaggerModule.createDocument(app, config, {
    extraModels: [
      ApiErrorResponseDto,
      CursorPaginationQueryDto,
      CursorPaginationMetaDto,
      OffsetPaginationQueryDto,
    ],
    operationIdFactory: (controllerKey: string, methodKey: string) =>
      `${controllerKey.replace(/Controller$/, '')}_${methodKey}`,
  });
}

export function setupSwaggerUi(app: INestApplication, docsPath = 'docs'): OpenAPIObject {
  const document = buildOpenApiDocument(app);
  SwaggerModule.setup(docsPath, app, document, {
    swaggerOptions: {
      persistAuthorization: false,
      displayRequestDuration: true,
    },
    customSiteTitle: 'JerseyTZ API Documentation',
  });
  return document;
}
