import 'reflect-metadata';
import { vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createJerseyTzApiClient } from '@jerseytz/api-client';
import { probeBackendReadiness } from '@jerseytz/api-client/server';
import { AppModule } from '../../src/app.module.js';
import { configureNestApplication } from '../../src/bootstrap.js';
import { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import {
  startIsolatedTestPostgres,
  type IsolatedPostgresHandle,
} from '../helpers/ephemeral-postgres.js';
import { startIsolatedTestRedis, type IsolatedRedisHandle } from '../helpers/ephemeral-redis.js';

describe('@jerseytz/api HTTP E2E, security, readiness & OpenAPI client suite', () => {
  let pg: IsolatedPostgresHandle;
  let redis: IsolatedRedisHandle;
  let app: NestExpressApplication;
  let baseUrl: string;

  beforeAll(async () => {
    [pg, redis] = await Promise.all([startIsolatedTestPostgres(), startIsolatedTestRedis()]);

    app = await NestFactory.create<NestExpressApplication>(
      AppModule.create({
        env: {
          NODE_ENV: 'development',
          JERSEYTZ_ENV: 'development',
          DATABASE_URL: pg.databaseUrl,
          REDIS_URL: redis.redisUrl,
          REDIS_KEY_PREFIX: redis.keyPrefix,
          CORS_ALLOWED_ORIGINS: 'http://127.0.0.1:3000,http://127.0.0.1:3001',
          RATE_LIMIT_WINDOW_MS: '60000',
          RATE_LIMIT_MAX_REQUESTS: '6',
          SWAGGER_ENABLED: 'true',
          LOG_LEVEL: 'silent',
        },
      }),
      { bufferLogs: true, bodyParser: false },
    );

    configureNestApplication(app);
    await app.listen(0, '127.0.0.1');
    const port = (app.getHttpServer().address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
  }, 45_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    await Promise.all([
      pg ? pg.cleanup() : Promise.resolve(),
      redis ? redis.cleanup() : Promise.resolve(),
    ]);
  }, 30_000);

  it('serves /api/v1/health, /api/v1/health/live, and /api/v1/health/ready with security & correlation headers', async () => {
    const liveRes = await request(baseUrl)
      .get('/api/v1/health/live')
      .set('X-Request-Id', 'req_e2e_health_live_01');

    expect(liveRes.status).toBe(200);
    expect(liveRes.headers['x-request-id']).toBe('req_e2e_health_live_01');
    expect(liveRes.headers['x-powered-by']).toBeUndefined();
    expect(liveRes.headers['x-content-type-options']).toBe('nosniff');
    expect(liveRes.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(liveRes.body.status).toBe('ok');

    const readyRes = await request(baseUrl).get('/api/v1/health/ready');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body).toEqual({
      status: 'ok',
      info: {
        database: { status: 'up' },
        redis: { status: 'up' },
      },
      error: {},
      details: {
        database: { status: 'up' },
        redis: { status: 'up' },
      },
    });
    expect(JSON.stringify(readyRes.body)).not.toContain('127.0.0.1');

    const summaryRes = await request(baseUrl).get('/api/v1/health');
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.status).toBe('ok');
    expect(summaryRes.body.checks).toEqual({
      process: 'up',
      database: 'up',
      redis: 'up',
    });
  });

  it('serves /api/v1/system/info and verifies typed @jerseytz/api-client against the live server', async () => {
    const client = createJerseyTzApiClient({
      baseUrl,
      correlationId: 'req_live_typed_client_01',
    });

    const { data, response } = await client.GET('/api/v1/system/info');
    expect(response.status).toBe(200);
    expect(response.headers.get('x-request-id')).toBe('req_live_typed_client_01');
    expect(data?.data).toEqual({
      name: 'JerseyTZ API',
      apiVersion: '1',
      currency: 'TZS',
      timezone: 'Africa/Dar_es_Salaam',
    });

    const probe = await probeBackendReadiness({ baseUrl });
    expect(probe.connected).toBe(true);
    expect(probe.statusCode).toBe(200);
  });

  it('enforces controlled CORS allowlist and rejects unapproved origins', async () => {
    const allowedPreflight = await request(baseUrl)
      .options('/api/v1/system/info')
      .set('Origin', 'http://127.0.0.1:3000')
      .set('Access-Control-Request-Method', 'GET');

    expect(allowedPreflight.headers['access-control-allow-origin']).toBe('http://127.0.0.1:3000');
    expect(allowedPreflight.headers['access-control-allow-credentials']).toBe('true');

    const blockedOrigin = await request(baseUrl)
      .get('/api/v1/system/info')
      .set('Origin', 'https://malicious.example');

    expect(blockedOrigin.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('handles unknown routes (404), malformed JSON (400), and Swagger UI (/docs) cleanly', async () => {
    const notFound = await request(baseUrl).get('/api/v1/does-not-exist');
    expect(notFound.status).toBe(404);
    expect(notFound.body).toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });
    expect(notFound.body.requestId).toMatch(/^req_/);

    const unversioned = await request(baseUrl).get('/api/system/info');
    expect(unversioned.status).toBe(404);

    const malformedJson = await request(baseUrl)
      .post('/api/v1/system/info')
      .set('Content-Type', 'application/json')
      .send('{"brokenJson": ');
    expect(malformedJson.status).toBe(400);
    expect(malformedJson.body.code).toBe('BAD_REQUEST');

    const docsRes = await request(baseUrl).get('/docs-json');
    expect(docsRes.status).toBe(200);
    expect(docsRes.body.openapi).toMatch(/^3\./);
    expect(docsRes.body.paths['/api/v1/system/info']).toBeDefined();
  });

  it('enforces Redis-backed rate limiting with HTTP 429 RATE_LIMIT_EXCEEDED', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) {
      const res = await request(baseUrl).get('/api/v1/system/info');
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);

    const throttledRes = await request(baseUrl).get('/api/v1/system/info');
    expect(throttledRes.status).toBe(429);
    expect(throttledRes.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('returns 503 on /health/ready while keeping /health/live 200 when a dependency fails, and disables /docs in production', async () => {
    const prismaService = app.get(PrismaService);
    const pingSpy = vi.spyOn(prismaService, 'ping').mockResolvedValueOnce(false);

    const failedReady = await request(baseUrl).get('/api/v1/health/ready');
    expect(failedReady.status).toBe(503);
    expect(failedReady.body.status).toBe('error');
    expect(failedReady.body.error).toEqual({
      database: { status: 'down' },
    });

    const stillLive = await request(baseUrl).get('/api/v1/health/live');
    expect(stillLive.status).toBe(200);
    pingSpy.mockRestore();

    // Production app instance: Swagger /docs disabled by default & HSTS header emitted
    const prodApp = await NestFactory.create<NestExpressApplication>(
      AppModule.create({
        env: {
          NODE_ENV: 'production',
          JERSEYTZ_ENV: 'production',
          DATABASE_URL: pg.databaseUrl.replace('jerseytz_dev_only', 'prod_safe_secret'),
          REDIS_URL: redis.redisUrl,
          REDIS_KEY_PREFIX: `${redis.keyPrefix}prod:`,
          MFA_ENCRYPTION_KEY: 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
          CHALLENGE_HMAC_SECRET: 'production-validation-test-key-0123456789',
          STORAGE_PROVIDER: 'local-s3',
          R2_ENDPOINT_URL: 'http://127.0.0.1:1',
          R2_ACCESS_KEY_ID: 'test-config-key',
          R2_SECRET_ACCESS_KEY: 'test-config-secret',
          R2_BUCKET_NAME: 'jerseytz-isolated-test',
          RATE_LIMIT_MAX_REQUESTS: '50',
          LOG_LEVEL: 'silent',
        },
      }),
      { bufferLogs: true, bodyParser: false },
    );

    try {
      configureNestApplication(prodApp);
      await prodApp.listen(0, '127.0.0.1');
      const prodPort = (prodApp.getHttpServer().address() as AddressInfo).port;
      const prodUrl = `http://127.0.0.1:${prodPort}`;

      const prodDocs = await request(prodUrl).get('/docs');
      expect(prodDocs.status).toBe(404);

      const prodLive = await request(prodUrl).get('/api/v1/health/live');
      expect(prodLive.status).toBe(200);
      expect(prodLive.headers['strict-transport-security']).toContain('max-age=63072000');
    } finally {
      await prodApp.close();
    }
  });
});
