import 'reflect-metadata';
import { ArgumentMetadata, HttpStatus } from '@nestjs/common';
import { HealthCheckService, HealthIndicatorService } from '@nestjs/terminus';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import pino from 'pino';
import {
  ApplicationException,
  CursorPaginationQueryDto,
  GlobalExceptionFilter,
  OffsetPaginationQueryDto,
  classifyPrismaError,
  createGlobalValidationPipe,
  resolveSafeRequestId,
} from '../../src/common/index.js';
import {
  appendPoolParameters,
  parseRedisConnectionOptions,
  redactConnectionUri,
  validateApiEnvironment,
} from '../../src/config/index.js';
import type { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import {
  PINO_REDACT_PATHS,
  REDACTED_VALUE,
  sanitizeUrlQueryForLogs,
} from '../../src/infrastructure/logging/redaction.config.js';
import type { RedisService } from '../../src/infrastructure/redis/redis.service.js';
import { HealthService } from '../../src/modules/health/health.service.js';

const baseValidEnv = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://jerseytz:secret_pw@127.0.0.1:5432/jerseytz?schema=public',
  REDIS_URL: 'redis://:redis_secret@127.0.0.1:6379/0',
  STOREFRONT_URL: 'http://127.0.0.1:3000',
  ADMIN_URL: 'http://127.0.0.1:3001',
};

describe('@jerseytz/api foundation unit suite', () => {
  describe('Environment validation & configuration parsing', () => {
    it('parses valid configuration, disables Swagger by default in production, and redacts connection URIs', () => {
      const dev = validateApiEnvironment(baseValidEnv);
      expect(dev.apiPort).toBe(3002);
      expect(dev.swaggerEnabled).toBe(true);
      expect(dev.appTimezone).toBe('Africa/Dar_es_Salaam');
      expect(dev.defaultCurrency).toBe('TZS');
      expect(dev.redisKeyPrefix).toBe('jtz:dev:');

      const prod = validateApiEnvironment({
        ...baseValidEnv,
        NODE_ENV: 'production',
        JERSEYTZ_ENV: 'production',
        DATABASE_URL: 'postgresql://prod_user:strong_secret@db.internal:5432/jerseytz',
        MFA_ENCRYPTION_KEY: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
        CHALLENGE_HMAC_SECRET: 'production-only-hmac-secret-with-more-than-32-characters',
        STORAGE_PROVIDER: 'r2',
        R2_ACCOUNT_ID: 'cf_account_placeholder',
        R2_ACCESS_KEY_ID: 'cf_access_key_placeholder',
        R2_SECRET_ACCESS_KEY: 'cf_secret_key_placeholder',
        R2_BUCKET_NAME: 'jerseytz-prod-media',
        R2_PUBLIC_BASE_URL: 'https://media.jerseytz.co.tz',
      });
      expect(prod.stage).toBe('production');
      expect(prod.swaggerEnabled).toBe(false);
      expect(prod.redisKeyPrefix).toBe('jtz:prod:');
      expect(prod.storageProvider).toBe('r2');

      expect(() =>
        validateApiEnvironment({
          ...baseValidEnv,
          NODE_ENV: 'production',
          JERSEYTZ_ENV: 'production',
          DATABASE_URL: 'postgresql://prod_user:strong_secret@db.internal:5432/jerseytz',
          MFA_ENCRYPTION_KEY: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
          CHALLENGE_HMAC_SECRET: 'production-only-hmac-secret-with-more-than-32-characters',
          STORAGE_PROVIDER: 'local-test',
        }),
      ).toThrow(/STORAGE_PROVIDER="local-test" is forbidden/);

      const redactedDb = redactConnectionUri(baseValidEnv.DATABASE_URL);
      expect(redactedDb).not.toContain('secret_pw');
      expect(redactedDb).toContain('REDACTED');

      const pooled = appendPoolParameters('postgresql://u:p@127.0.0.1:5432/jerseytz', 15, 7);
      expect(pooled).toContain('connection_limit=15');
      expect(pooled).toContain('connect_timeout=7');

      const redisOpts = parseRedisConnectionOptions(
        'rediss://default:my_secret@cache.internal:6380/2',
        'jtz:prod:',
        4000,
      );
      expect(redisOpts.tls).toBe(true);
      expect(redisOpts.port).toBe(6380);
      expect(redisOpts.db).toBe(2);
      expect(redisOpts.redactedUrl).not.toContain('my_secret');
    });

    it('rejects malformed URLs, invalid ports, wildcard CORS, and leaked dev flags in production', () => {
      expect(() =>
        validateApiEnvironment({ ...baseValidEnv, DATABASE_URL: 'mysql://127.0.0.1/db' }),
      ).toThrow(/DATABASE_URL must start with postgresql/);

      expect(() =>
        validateApiEnvironment({ ...baseValidEnv, REDIS_URL: 'http://127.0.0.1:6379' }),
      ).toThrow(/REDIS_URL must start with redis/);

      expect(() => validateApiEnvironment({ ...baseValidEnv, API_PORT: '70000' })).toThrow(
        /API_PORT/,
      );

      expect(() => validateApiEnvironment({ ...baseValidEnv, CORS_ALLOWED_ORIGINS: '*' })).toThrow(
        /wildcard "\*"/,
      );

      expect(() =>
        validateApiEnvironment({
          ...baseValidEnv,
          CORS_ALLOWED_ORIGINS: 'http://127.0.0.1:3000/with-path',
        }),
      ).toThrow(/bare origin without path/);

      expect(() =>
        validateApiEnvironment({
          ...baseValidEnv,
          NODE_ENV: 'production',
          JERSEYTZ_ADMIN_PREVIEW: '1',
        }),
      ).toThrow(/JERSEYTZ_ADMIN_PREVIEW=1 is forbidden/);

      expect(() =>
        validateApiEnvironment({
          ...baseValidEnv,
          NODE_ENV: 'production',
          DATABASE_URL: 'postgresql://jerseytz:jerseytz_dev_only@db.internal:5432/jerseytz',
        }),
      ).toThrow(/Default local development database credentials are forbidden/);
    });
  });

  describe('Request correlation & log-injection prevention', () => {
    it('preserves safe correlation IDs and replaces CRLF / oversized / malformed headers', () => {
      expect(resolveSafeRequestId('req_client-trace-2026.01')).toBe('req_client-trace-2026.01');
      expect(resolveSafeRequestId('bad\r\ninjected-log-line')).toMatch(/^req_[0-9a-f-]{36}$/);
      expect(resolveSafeRequestId('short')).toMatch(/^req_[0-9a-f-]{36}$/);
      expect(resolveSafeRequestId('x'.repeat(200))).toMatch(/^req_[0-9a-f-]{36}$/);
      expect(resolveSafeRequestId(undefined)).toMatch(/^req_[0-9a-f-]{36}$/);
    });
  });

  describe('Global DTO & pagination validation', () => {
    const pipe = createGlobalValidationPipe();
    const queryMeta: ArgumentMetadata = {
      type: 'query',
      metatype: CursorPaginationQueryDto,
      data: '',
    };

    it('transforms valid pagination queries and rejects non-whitelisted or out-of-bounds fields', async () => {
      const valid = (await pipe.transform(
        { limit: '40', cursor: 'eyJpZCI6IjEyMyJ9' },
        queryMeta,
      )) as CursorPaginationQueryDto;
      expect(valid.limit).toBe(40);
      expect(valid.cursor).toBe('eyJpZCI6IjEyMyJ9');

      await expect(pipe.transform({ limit: '250' }, queryMeta)).rejects.toBeInstanceOf(
        ApplicationException,
      );

      await expect(
        pipe.transform({ cursor: 'invalid cursor with spaces!' }, queryMeta),
      ).rejects.toBeInstanceOf(ApplicationException);

      await expect(
        pipe.transform({ limit: '10', unexpectedField: 'hack' }, queryMeta),
      ).rejects.toBeInstanceOf(ApplicationException);

      const offsetMeta: ArgumentMetadata = {
        type: 'query',
        metatype: OffsetPaginationQueryDto,
        data: '',
      };
      const validOffset = (await pipe.transform(
        { page: '2', limit: '50' },
        offsetMeta,
      )) as OffsetPaginationQueryDto;
      expect(validOffset.page).toBe(2);
      expect(validOffset.limit).toBe(50);
    });
  });

  describe('Structured logging PII & secret redaction', () => {
    it('redacts authorization, cookies, passwords, tokens, connection strings, phone, email, and query secrets', () => {
      const lines: string[] = [];
      const logger = pino(
        {
          redact: { paths: PINO_REDACT_PATHS, censor: REDACTED_VALUE },
        },
        {
          write(msg: string) {
            lines.push(msg);
          },
        },
      );

      logger.info({
        req: {
          headers: {
            authorization: 'Bearer super_secret_jwt',
            cookie: 'jtz_staff_sid=raw_cookie_secret',
          },
        },
        customer: {
          email: 'amina@example.co.tz',
          phone: '+255712345678',
          shippingAddress: 'Plot 42, Masaki',
        },
        databaseUrl: 'postgresql://u:raw_db_pass@host:5432/db',
        password: 'plain_password_123',
      });

      const serialized = lines.join('\n');
      expect(serialized).not.toContain('super_secret_jwt');
      expect(serialized).not.toContain('raw_cookie_secret');
      expect(serialized).not.toContain('amina@example.co.tz');
      expect(serialized).not.toContain('+255712345678');
      expect(serialized).not.toContain('Plot 42, Masaki');
      expect(serialized).not.toContain('raw_db_pass');
      expect(serialized).not.toContain('plain_password_123');
      expect(serialized).toContain(REDACTED_VALUE);

      expect(
        sanitizeUrlQueryForLogs(
          '/api/v1/orders/track?reference=JTZ-100&phone=%2B255712345678&token=abc123',
        ),
      ).toBe(`/api/v1/orders/track?reference=JTZ-100&phone=%5BREDACTED%5D&token=%5BREDACTED%5D`);
    });
  });

  describe('Database error classification & GlobalExceptionFilter sanitization', () => {
    it('maps Prisma constraint and connectivity errors without leaking SQL or internal metadata', () => {
      const uniqueErr = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the fields: (`email`)',
        { code: 'P2002', clientVersion: '6.19.3', meta: { target: ['email'] } },
      );
      const mappedUnique = classifyPrismaError(uniqueErr);
      expect(mappedUnique).toEqual({
        statusCode: HttpStatus.CONFLICT,
        code: 'CONFLICT',
        publicMessage: 'A record with the provided unique identifier already exists.',
        prismaCode: 'P2002',
      });

      const connErr = new Prisma.PrismaClientInitializationError(
        "Can't reach database server at `db.secret.internal:5432`",
        '6.19.3',
        'P1001',
      );
      const mappedConn = classifyPrismaError(connErr);
      expect(mappedConn?.statusCode).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect(mappedConn?.code).toBe('DATABASE_UNAVAILABLE');
      expect(mappedConn?.publicMessage).not.toContain('db.secret.internal');
    });

    it('formats ThrottlerException and unexpected errors with requestId and zero stack leakage', () => {
      const filter = new GlobalExceptionFilter();
      let capturedStatus = 0;
      let capturedJson: Record<string, unknown> = {};
      const headers: Record<string, string> = {};

      const mockHost = {
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'GET',
            url: '/api/v1/system/info',
            requestId: 'req_unit_filter_01',
            headers: {},
          }),
          getResponse: () => ({
            setHeader: (k: string, v: string) => {
              headers[k] = v;
            },
            status: (code: number) => {
              capturedStatus = code;
              return {
                json: (payload: Record<string, unknown>) => {
                  capturedJson = payload;
                },
              };
            },
          }),
        }),
      } as unknown as Parameters<GlobalExceptionFilter['catch']>[1];

      filter.catch(new ThrottlerException(), mockHost);
      expect(capturedStatus).toBe(429);
      expect(capturedJson).toEqual({
        statusCode: 429,
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please wait before retrying.',
        requestId: 'req_unit_filter_01',
      });

      filter.catch(new Error('SELECT * FROM staff_members WHERE password_hash = secret'), mockHost);
      expect(capturedStatus).toBe(500);
      expect(capturedJson).toEqual({
        statusCode: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected internal error occurred.',
        requestId: 'req_unit_filter_01',
      });
    });
  });

  describe('HealthService liveness vs readiness semantics', () => {
    it('keeps liveness ok while failing readiness when either PostgreSQL or Redis is down', async () => {
      let dbHealthy = true;
      let redisHealthy = false;

      const healthCheck = new HealthCheckService(
        {
          execute: async (indicators: Array<() => Promise<unknown>>) =>
            Promise.all(indicators.map((fn: () => Promise<unknown>) => fn())),
        } as never,
        { error: () => undefined, log: () => undefined, warn: () => undefined } as never,
        { error: () => undefined, log: () => undefined, warn: () => undefined } as never,
      );
      const indicator = new HealthIndicatorService();
      const service = new HealthService(
        healthCheck,
        indicator,
        { ping: async () => dbHealthy } as never as PrismaService,
        { ping: async () => redisHealthy } as never as RedisService,
      );

      expect(service.getLiveness().status).toBe('ok');

      const degradedSummary = await service.getSafeSummary();
      expect(degradedSummary.httpStatus).toBe(503);
      expect(degradedSummary.body.status).toBe('degraded');
      expect(degradedSummary.body.checks).toEqual({
        process: 'up',
        database: 'up',
        redis: 'down',
      });

      redisHealthy = true;
      dbHealthy = true;
      const healthySummary = await service.getSafeSummary();
      expect(healthySummary.httpStatus).toBe(200);
      expect(healthySummary.body.status).toBe('ok');
    });
  });
});
