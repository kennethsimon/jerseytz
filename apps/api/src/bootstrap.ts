import { VersioningType, type INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import express from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { createGlobalValidationPipe } from './common/pipes/validation.pipe.js';
import { appConfig, type AppRuntimeConfig } from './config/app.config.js';
import { securityConfig, type SecurityRuntimeConfig } from './config/security.config.js';
import { setupSwaggerUi } from './swagger.setup.js';

export function configureNestApplication(app: INestApplication): void {
  const expressApp = app as NestExpressApplication;
  const appCfg = app.get<AppRuntimeConfig>(appConfig.KEY);
  const secCfg = app.get<SecurityRuntimeConfig>(securityConfig.KEY);

  app.useLogger(app.get(Logger));

  expressApp.disable('x-powered-by');
  if (secCfg.trustProxy !== false) {
    expressApp.set('trust proxy', secCfg.trustProxy);
  }

  // Request body size limits
  expressApp.use(express.json({ limit: secCfg.bodyLimitBytes }));
  expressApp.use(express.urlencoded({ extended: true, limit: secCfg.bodyLimitBytes }));

  // HTTP security headers via Helmet (strict API CSP, relaxed strictly on /docs when Swagger UI is enabled)
  const apiHelmet = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
    hsts:
      appCfg.stage === 'production' || appCfg.stage === 'staging'
        ? { maxAge: 63_072_000, includeSubDomains: true, preload: true }
        : false,
  });

  const swaggerHelmet = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        frameAncestors: ["'none'"],
      },
    },
  });

  expressApp.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (appCfg.swaggerEnabled && (req.path === '/docs' || req.path.startsWith('/docs/'))) {
      return swaggerHelmet(req, res, next);
    }
    return apiHelmet(req, res, next);
  });

  // Controlled CORS allowlist (never allows wildcard '*' with credentials)
  const allowedOrigins = new Set(secCfg.corsAllowedOrigins);
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Accept',
      'Authorization',
      'X-Request-Id',
      'X-CSRF-Token',
      'Idempotency-Key',
    ],
    exposedHeaders: [
      'X-Request-Id',
      'Retry-After',
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
    ],
    credentials: true,
    maxAge: 600,
  });

  // Consistent URI versioning (/api/v1/*) without duplicate prefixes
  app.setGlobalPrefix(appCfg.apiPrefix);
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: appCfg.apiVersion,
  });

  app.useGlobalPipes(createGlobalValidationPipe());
  app.enableShutdownHooks();

  if (appCfg.swaggerEnabled) {
    setupSwaggerUi(app, 'docs');
  }
}
