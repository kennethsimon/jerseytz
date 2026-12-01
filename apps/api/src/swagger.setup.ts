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
        '**Phase 12.1 Scope:** Operational infrastructure foundation (`/api/v1/health/*` and `/api/v1/system/info`).',
        '**Planned Authentication Conventions (Phase 12.2+):**',
        '- Customer storefront sessions (`jtz_cust_sid`, `HttpOnly; Secure; SameSite=Lax`)',
        '- Administrative staff sessions (`jtz_staff_sid`, `HttpOnly; Secure; SameSite=Strict` + MFA)',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addTag('Health', 'Liveness, readiness, and safe dependency health probes')
    .addTag('System', 'Public non-sensitive platform metadata')
    .addCookieAuth(
      'jtz_cust_sid',
      {
        type: 'apiKey',
        in: 'cookie',
        description: 'Reserved for Phase 12.2+ customer session authentication (not active yet).',
      },
      'customer-cookie',
    )
    .addCookieAuth(
      'jtz_staff_sid',
      {
        type: 'apiKey',
        in: 'cookie',
        description: 'Reserved for Phase 12.2+ staff session authentication (not active yet).',
      },
      'staff-cookie',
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
