import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MetadataScanner, ModulesContainer, NestFactory, Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import sharp from 'sharp';
import { districtsFor, regions, wardsFor } from '@jerseytz/domain';
import { AppModule } from '../../src/app.module.js';
import { configureNestApplication } from '../../src/bootstrap.js';
import { IS_PUBLIC_KEY } from '../../src/common/decorators/public.decorator.js';
import { AUTH_POLICY_KEY } from '../../src/modules/permissions/auth.decorators.js';
import {
  startIsolatedTestPostgres,
  type IsolatedPostgresHandle,
} from '../helpers/ephemeral-postgres.js';
import { startIsolatedTestRedis, type IsolatedRedisHandle } from '../helpers/ephemeral-redis.js';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function extractCookies(setCookieHeader: string | string[] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  for (const raw of list) {
    const first = raw.split(';')[0] ?? '';
    const eq = first.indexOf('=');
    if (eq > 0) {
      out[first.slice(0, eq).trim()] = decodeURIComponent(first.slice(eq + 1).trim());
    }
  }
  return out;
}

function formatCookieHeader(jar: Record<string, string>): string {
  return Object.entries(jar)
    .filter(([, v]) => v.length > 0)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('; ');
}

describe('Phase 12.2 — API E2E, Bootstrap, MFA & Explicit RBAC Regression Matrix', () => {
  let pg: IsolatedPostgresHandle;
  let redis: IsolatedRedisHandle;
  let app: NestExpressApplication;
  let baseUrl: string;

  const STORE_ORIGIN = 'http://127.0.0.1:3000';
  const ADMIN_ORIGIN = 'http://127.0.0.1:3001';

  let ownerJar: Record<string, string> = {};
  let ownerStaffId = '';
  let ownerTotp!: OTPAuth.TOTP;
  let ownerRecoveryCodes: string[] = [];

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
          CORS_ALLOWED_ORIGINS: `${STORE_ORIGIN},${ADMIN_ORIGIN}`,
          MFA_ENCRYPTION_KEY: 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
          AUTH_CHALLENGE_HMAC_SECRET: 'e2e-regression-matrix-hmac-secret-2026-jerseytz',
          ENABLE_DEV_AUTH_SANDBOX: 'true',
          RATE_LIMIT_WINDOW_MS: '60000',
          RATE_LIMIT_MAX_REQUESTS: '500',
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
  }, 60_000);

  afterAll(async () => {
    if (app) await app.close();
    await Promise.all([
      pg ? pg.cleanup() : Promise.resolve(),
      redis ? redis.cleanup() : Promise.resolve(),
    ]);
  }, 30_000);

  it('verifies every NestJS controller endpoint explicitly declares @Public() or an AUTH_POLICY_KEY (default-deny)', () => {
    const modulesContainer = app.get(ModulesContainer);
    const reflector = app.get(Reflector);
    const scanner = new MetadataScanner();
    const unannotated: string[] = [];

    for (const moduleRef of modulesContainer.values()) {
      for (const controllerWrapper of moduleRef.controllers.values()) {
        const instance = controllerWrapper.instance;
        const metatype = controllerWrapper.metatype;
        if (!instance || !metatype) continue;
        // Skip external library internal controllers if any lack route path metadata
        const controllerPath = Reflect.getMetadata('path', metatype);
        if (controllerPath === undefined) continue;

        const proto = Object.getPrototypeOf(instance);
        const methodNames = scanner.getAllMethodNames(proto);
        for (const methodName of methodNames) {
          const handler = proto[methodName];
          if (typeof handler !== 'function') continue;
          const routePath = Reflect.getMetadata('path', handler);
          if (routePath === undefined) continue;

          const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, metatype]);
          const authPolicy = reflector.getAllAndOverride<unknown>(AUTH_POLICY_KEY, [
            handler,
            metatype,
          ]);
          if (!isPublic && !authPolicy) {
            unannotated.push(`${metatype.name}.${methodName}`);
          }
        }
      }
    }

    expect(unannotated).toEqual([]);
  });

  it('bootstraps initial Store Owner via CLI securely (rejects --password flag, blocks accidental duplicate owner)', () => {
    // 1. Passing --password on CLI MUST fail immediately
    expect(() =>
      execFileSync(
        'npx',
        [
          'tsx',
          'scripts/bootstrap-owner.ts',
          '--email',
          'owner@jerseytz.co.tz',
          '--first-name',
          'Kenneth',
          '--last-name',
          'Simon',
          '--password',
          'leaked-cli-password-2026',
        ],
        {
          cwd: apiRoot,
          env: { ...process.env, DATABASE_URL: pg.databaseUrl },
          stdio: 'pipe',
        },
      ),
    ).toThrow();

    // 2. Piping passphrase via stdin succeeds and creates Store Owner pending MFA enrollment
    const out = execFileSync(
      'npx',
      [
        'tsx',
        'scripts/bootstrap-owner.ts',
        '--email',
        'owner@jerseytz.co.tz',
        '--first-name',
        'Kenneth',
        '--last-name',
        'Simon',
      ],
      {
        cwd: apiRoot,
        env: {
          ...process.env,
          DATABASE_URL: pg.databaseUrl,
          JERSEYTZ_OWNER_BOOTSTRAP_PASSWORD_STDIN: '1',
        },
        input: 'owner-bootstrap-passphrase-2026\n',
        encoding: 'utf8',
      },
    );
    expect(out).toContain('owner@jerseytz.co.tz');

    // 3. Re-running bootstrap without --allow-additional-owner MUST fail safely
    expect(() =>
      execFileSync(
        'npx',
        [
          'tsx',
          'scripts/bootstrap-owner.ts',
          '--email',
          'second.owner@jerseytz.co.tz',
          '--first-name',
          'Second',
          '--last-name',
          'Owner',
        ],
        {
          cwd: apiRoot,
          env: {
            ...process.env,
            DATABASE_URL: pg.databaseUrl,
            JERSEYTZ_OWNER_BOOTSTRAP_PASSWORD_STDIN: '1',
          },
          input: 'second-owner-passphrase-2026\n',
          stdio: 'pipe',
        },
      ),
    ).toThrow();
  });

  it('completes Store Owner login, enforces pre-MFA 403 boundary, TOTP enrollment, replay rejection & recovery codes', async () => {
    // 1. Owner signs in -> receives mfa_enrollment_required + restricted jtz_staff_preauth cookie
    const loginRes = await request(baseUrl)
      .post('/api/v1/auth/staff/login')
      .set('Origin', ADMIN_ORIGIN)
      .send({
        email: 'owner@jerseytz.co.tz',
        password: 'owner-bootstrap-passphrase-2026',
      });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.status).toBe('mfa_enrollment_required');

    const rawSetCookies = (loginRes.headers['set-cookie'] as unknown as string[]) ?? [];
    const preauthCookieHeader = rawSetCookies.find(c => c.startsWith('jtz_staff_preauth='));
    expect(preauthCookieHeader).toBeDefined();
    expect(preauthCookieHeader).toContain('HttpOnly');
    expect(preauthCookieHeader).toContain('SameSite=Strict');
    expect(preauthCookieHeader).not.toContain('Domain=');

    const preJar = extractCookies(loginRes.headers['set-cookie']);

    // 2. Incomplete MFA pre-auth session MUST get 403 MFA_VERIFICATION_REQUIRED on /api/v1/admin/*
    const preAdminAttempt = await request(baseUrl)
      .get('/api/v1/admin/staff')
      .set('Cookie', formatCookieHeader(preJar));
    expect(preAdminAttempt.status).toBe(403);
    expect(preAdminAttempt.body.code).toBe('MFA_VERIFICATION_REQUIRED');

    // 3. Enroll TOTP & confirm -> upgrades to jtz_staff_sid + returns 10 single-use recovery codes
    const enrollRes = await request(baseUrl)
      .post('/api/v1/auth/staff/mfa/enroll')
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(preJar))
      .set('X-CSRF-Token', preJar.jtz_staff_csrf!)
      .send({});
    expect(enrollRes.status).toBe(200);
    expect(enrollRes.body.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);

    ownerTotp = new OTPAuth.TOTP({
      issuer: 'JerseyTZ Admin',
      label: 'owner@jerseytz.co.tz',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(enrollRes.body.manualSetupKey as string),
    });
    const firstCode = ownerTotp.generate();

    const confirmRes = await request(baseUrl)
      .post('/api/v1/auth/staff/mfa/enroll/confirm')
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(preJar))
      .set('X-CSRF-Token', preJar.jtz_staff_csrf!)
      .send({ code: firstCode });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.recoveryCodes).toHaveLength(10);

    const sessionCookieLine = (confirmRes.headers['set-cookie'] as unknown as string[]).find(c =>
      c.startsWith('jtz_staff_sid='),
    );
    expect(sessionCookieLine).toContain('HttpOnly');
    expect(sessionCookieLine).toContain('SameSite=Strict');
    expect(sessionCookieLine).not.toContain('Domain=');

    ownerJar = { ...preJar, ...extractCookies(confirmRes.headers['set-cookie']) };
    ownerStaffId = confirmRes.body.staff.id as string;
    ownerRecoveryCodes = confirmRes.body.recoveryCodes as string[];

    // 4. Test TOTP Replay Protection within the same 30s timestep!
    const secondPreLogin = await request(baseUrl)
      .post('/api/v1/auth/staff/login')
      .set('Origin', ADMIN_ORIGIN)
      .send({
        email: 'owner@jerseytz.co.tz',
        password: 'owner-bootstrap-passphrase-2026',
      });
    expect(secondPreLogin.body.status).toBe('mfa_challenge_required');
    const replayPreJar = extractCookies(secondPreLogin.headers['set-cookie']);

    const replayAttempt = await request(baseUrl)
      .post('/api/v1/auth/staff/mfa/challenge')
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(replayPreJar))
      .set('X-CSRF-Token', replayPreJar.jtz_staff_csrf!)
      .send({ code: firstCode });
    expect([401, 409]).toContain(replayAttempt.status);

    // 5. Regenerate recovery codes -> invalidates old recovery codes, issues 10 fresh ones
    const oldCode = ownerRecoveryCodes[0]!;
    const regenRes = await request(baseUrl)
      .post('/api/v1/admin/security/mfa/recovery-codes/regenerate')
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(ownerJar))
      .set('X-CSRF-Token', ownerJar.jtz_staff_csrf!)
      .send({ currentPassword: 'owner-bootstrap-passphrase-2026' });
    expect(regenRes.status).toBe(200);
    expect(regenRes.body.recoveryCodes).toHaveLength(10);
    const freshCode = regenRes.body.recoveryCodes[0] as string;

    // Old invalidated recovery code MUST fail
    const oldCodeAttempt = await request(baseUrl)
      .post('/api/v1/auth/staff/mfa/recovery')
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(replayPreJar))
      .set('X-CSRF-Token', replayPreJar.jtz_staff_csrf!)
      .send({ recoveryCode: oldCode });
    expect(oldCodeAttempt.status).toBe(401);

    // Fresh recovery code succeeds once and establishes a session
    const recSuccess = await request(baseUrl)
      .post('/api/v1/auth/staff/mfa/recovery')
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(replayPreJar))
      .set('X-CSRF-Token', replayPreJar.jtz_staff_csrf!)
      .send({ recoveryCode: freshCode });
    expect(recSuccess.status).toBe(200);

    // Reusing that same consumed recovery code on another pre-auth session MUST fail
    const thirdPreLogin = await request(baseUrl)
      .post('/api/v1/auth/staff/login')
      .set('Origin', ADMIN_ORIGIN)
      .send({
        email: 'owner@jerseytz.co.tz',
        password: 'owner-bootstrap-passphrase-2026',
      });
    const thirdPreJar = extractCookies(thirdPreLogin.headers['set-cookie']);
    const reuseAttempt = await request(baseUrl)
      .post('/api/v1/auth/staff/mfa/recovery')
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(thirdPreJar))
      .set('X-CSRF-Token', thirdPreJar.jtz_staff_csrf!)
      .send({ recoveryCode: freshCode });
    expect(reuseAttempt.status).toBe(401);
  });

  it('publishes a validated image and product, posts stock, and excludes archived catalogue data', async () => {
    const api = request(baseUrl);
    const staff = (call: request.Test) =>
      call
        .set('Origin', ADMIN_ORIGIN)
        .set('Cookie', formatCookieHeader(ownerJar))
        .set('X-CSRF-Token', ownerJar.jtz_staff_csrf!);
    const image = await sharp({
      create: { width: 64, height: 64, channels: 3, background: '#e60032' },
    })
      .png()
      .toBuffer();
    expect(
      (
        await api
          .post('/api/v1/admin/media/uploads')
          .send({ filename: 'test.png', byteSize: image.length, contentType: 'image/png' })
      ).status,
    ).toBe(401);
    const grant = await staff(api.post('/api/v1/admin/media/uploads')).send({
      filename: 'test.png',
      byteSize: image.length,
      contentType: 'image/png',
    });
    expect(grant.status, JSON.stringify(grant.body)).toBe(201);
    const complete = () =>
      staff(api.post(`/api/v1/admin/media/uploads/${grant.body.uploadId}/complete`)).send({
        awaitProcessing: true,
      });
    expect((await complete()).status).toBe(400);
    const upload = new URL(grant.body.uploadUrl);
    const put = await api
      .put(upload.pathname + upload.search)
      .set('Content-Type', 'image/png')
      .send(image);
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const asset = await complete();
    expect(asset.status, JSON.stringify(asset.body)).toBe(200);
    expect(asset.body).toMatchObject({ width: 64, height: 64, status: 'ready' });
    expect((await complete()).body.id).toBe(asset.body.id);

    const brand = await staff(api.post('/api/v1/admin/brands')).send({
      name: 'Test kit manufacturer',
      slug: 'test-kit-manufacturer',
    });
    expect(brand.status, JSON.stringify(brand.body)).toBe(201);
    const team = await staff(api.post('/api/v1/admin/teams')).send({
      name: 'Test national team',
      type: 'national',
      country: 'Tanzania',
    });
    expect(team.status, JSON.stringify(team.body)).toBe(201);
    const created = await staff(api.post('/api/v1/admin/products')).send({
      name: 'Synthetic red shirt',
      slug: 'synthetic-red-shirt',
      category: 'national',
      season: '2026',
      type: 'Football jersey',
      description: 'Synthetic jersey for lifecycle tests.',
      edition: 'Home jersey',
      brandId: brand.body.id,
      teamId: team.body.id,
      price: 65000,
      cost: 22000,
      media: [{ key: asset.body.key }],
      variants: [{ size: 'M', sku: 'E2E-SHIRT-M', tracked: true }],
      personalization: { enabled: true, fee: 5000 },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = created.body.id;
    const product = () => api.get('/api/v1/catalogue/products/synthetic-red-shirt');
    expect((await product()).status).toBe(404);
    const location = await staff(api.post('/api/v1/admin/inventory/locations')).send({
      name: 'Test warehouse',
      code: 'TEST-HOUSE',
    });
    expect(location.status, JSON.stringify(location.body)).toBe(201);
    const adjustment = await staff(api.post('/api/v1/admin/inventory/adjustments'))
      .set('Idempotency-Key', 'catalogue-e2e-receipt')
      .send({
        locationId: location.body.id,
        reason: 'test receipt',
        items: [{ variantId: created.body.variants[0].id, operation: 'receive', quantity: 4 }],
      });
    expect(adjustment.status, JSON.stringify(adjustment.body)).toBe(201);
    const low = await staff(api.get('/api/v1/admin/inventory/low-stock')).query({
      locationId: location.body.id,
      variantId: created.body.variants[0].id,
    });
    expect(low.status, JSON.stringify(low.body)).toBe(200);
    expect(low.body).toEqual([expect.objectContaining({ onHand: 4, available: 4 })]);
    const published = await staff(api.post(`/api/v1/admin/products/${id}/publish`));
    expect([200, 201], JSON.stringify(published.body)).toContain(published.status);
    const catalogue = await api.get('/api/v1/catalogue/storefront-bundle');
    expect(catalogue.status, JSON.stringify(catalogue.body)).toBe(200);
    expect(catalogue.body.products.find((row: { id: string }) => row.id === id)).toMatchObject({
      price: 65000,
      variants: [{ size: 'M', inventory: 4 }],
      personalization: { fee: 5000 },
    });
    expect(JSON.stringify(catalogue.body)).not.toContain('22000');
    const listed = await api.get('/api/v1/catalogue/products').query({ category: 'national' });
    expect(listed.status, JSON.stringify(listed.body)).toBe(200);
    expect(JSON.stringify(listed.body)).toContain('synthetic-red-shirt');
    const searched = await api.get('/api/v1/catalogue/search').query({ q: 'synthetic red' });
    expect(searched.status, JSON.stringify(searched.body)).toBe(200);
    expect(JSON.stringify(searched.body)).toContain('synthetic-red-shirt');
    const derivative = await api.get(`/api/v1/media/public/${asset.body.key}?variant=card`);
    expect(derivative.status).toBe(200);
    expect(derivative.headers['content-type']).toMatch(/^image\/webp/);
    expect((await staff(api.delete(`/api/v1/admin/media/${asset.body.id}`))).status).toBe(409);
    expect((await api.get(`/api/v1/media/public/${asset.body.key}`)).status).toBe(200);
    const archived = await staff(api.post(`/api/v1/admin/products/${id}/archive`));
    expect([200, 201]).toContain(archived.status);
    expect((await product()).status).toBe(404);
  });

  it('completes full Customer E2E lifecycle, Tanzania phone login, address CRUD & cross-customer IDOR rejection', async () => {
    // Customer A registers & verifies
    const regA = await request(baseUrl)
      .post('/api/v1/auth/customer/register')
      .set('Origin', STORE_ORIGIN)
      .send({
        firstName: 'Amina',
        lastName: 'Mwakasege',
        email: 'amina.e2e@jerseytz.co.tz',
        phone: '0712 345 678',
        password: 'amina-dar-matchday-passphrase-2026',
        acceptedPolicies: { termsVersion: '1.0', privacyVersion: '1.0' },
        marketingConsent: true,
      });
    expect(regA.status).toBe(202);
    const challJarA = extractCookies(regA.headers['set-cookie']);

    const outboxA = await request(baseUrl).get(
      '/api/v1/dev/testing/outbox?destination=amina.e2e@jerseytz.co.tz',
    );
    const otpA = outboxA.body.items[0].code as string;

    const verifyA = await request(baseUrl)
      .post('/api/v1/auth/customer/verification/confirm')
      .set('Origin', STORE_ORIGIN)
      .set('Cookie', formatCookieHeader(challJarA))
      .set('X-CSRF-Token', challJarA.jtz_cust_csrf!)
      .send({ code: otpA });
    expect(verifyA.status).toBe(200);

    const custCookieHeader = (verifyA.headers['set-cookie'] as unknown as string[]).find(c =>
      c.startsWith('jtz_cust_sid='),
    );
    expect(custCookieHeader).toContain('HttpOnly');
    expect(custCookieHeader).toContain('SameSite=Lax');
    expect(custCookieHeader).not.toContain('Domain=');

    let jarA = { ...challJarA, ...extractCookies(verifyA.headers['set-cookie']) };

    // Profile, Preferences & Address CRUD
    const overviewA = await request(baseUrl)
      .get('/api/v1/account/overview')
      .set('Cookie', formatCookieHeader(jarA));
    expect(overviewA.status).toBe(200);
    expect(overviewA.body.customer.phone).toBe('+255712345678');

    const sampleRegion = regions[0]!;
    const sampleDistrict = districtsFor(sampleRegion.id)[0]!;
    const sampleWard = wardsFor(sampleRegion.id, sampleDistrict.id)[0];

    const createAddrA = await request(baseUrl)
      .post('/api/v1/account/addresses')
      .set('Origin', STORE_ORIGIN)
      .set('Cookie', formatCookieHeader(jarA))
      .set('X-CSRF-Token', jarA.jtz_cust_csrf!)
      .send({
        label: 'Home',
        recipient: 'Amina Mwakasege',
        phone: '0712345678',
        region: sampleRegion.id,
        district: sampleDistrict.id,
        ...(sampleWard ? { ward: sampleWard.id } : {}),
        street: 'Haile Selassie Road, Masaki',
        landmark: 'Near Sea Cliff Village',
      });
    expect(createAddrA.status).toBe(201);
    const addrAId = createAddrA.body.id as string;

    // Customer B registers & verifies -> attempts cross-customer IDOR against Customer A's address!
    const regB = await request(baseUrl)
      .post('/api/v1/auth/customer/register')
      .set('Origin', STORE_ORIGIN)
      .send({
        firstName: 'Kelvin',
        lastName: 'Lyimo',
        email: 'kelvin.idor@jerseytz.co.tz',
        phone: '0755 111 222',
        password: 'kelvin-arusha-passphrase-2026',
        acceptedPolicies: { termsVersion: '1.0', privacyVersion: '1.0' },
      });
    const challJarB = extractCookies(regB.headers['set-cookie']);
    const outboxB = await request(baseUrl).get(
      '/api/v1/dev/testing/outbox?destination=kelvin.idor@jerseytz.co.tz',
    );
    const verifyB = await request(baseUrl)
      .post('/api/v1/auth/customer/verification/confirm')
      .set('Origin', STORE_ORIGIN)
      .set('Cookie', formatCookieHeader(challJarB))
      .set('X-CSRF-Token', challJarB.jtz_cust_csrf!)
      .send({ code: outboxB.body.items[0].code });
    const jarB = { ...challJarB, ...extractCookies(verifyB.headers['set-cookie']) };

    const idorPatch = await request(baseUrl)
      .patch(`/api/v1/account/addresses/${addrAId}`)
      .set('Origin', STORE_ORIGIN)
      .set('Cookie', formatCookieHeader(jarB))
      .set('X-CSRF-Token', jarB.jtz_cust_csrf!)
      .send({
        label: 'Hijacked',
        recipient: 'Kelvin Lyimo',
        phone: '0755111222',
        region: sampleRegion.id,
        district: sampleDistrict.id,
        ...(sampleWard ? { ward: sampleWard.id } : {}),
        street: 'Clock Tower Road',
      });
    expect(idorPatch.status).toBe(404);

    const idorDelete = await request(baseUrl)
      .delete(`/api/v1/account/addresses/${addrAId}`)
      .set('Origin', STORE_ORIGIN)
      .set('Cookie', formatCookieHeader(jarB))
      .set('X-CSRF-Token', jarB.jtz_cust_csrf!);
    expect(idorDelete.status).toBe(404);

    // Customer A signs in on a second device using local Tanzania phone format (0712 345 678)
    const phoneLogin = await request(baseUrl)
      .post('/api/v1/auth/customer/login')
      .set('Origin', STORE_ORIGIN)
      .send({
        identifier: '0712 345 678',
        password: 'amina-dar-matchday-passphrase-2026',
      });
    expect(phoneLogin.status).toBe(200);
    const secondDeviceJarA = extractCookies(phoneLogin.headers['set-cookie']);

    // Customer A changes password on device 1 -> rotates session 1 and revokes device 2!
    const pwChange = await request(baseUrl)
      .post('/api/v1/auth/customer/password/change')
      .set('Origin', STORE_ORIGIN)
      .set('Cookie', formatCookieHeader(jarA))
      .set('X-CSRF-Token', jarA.jtz_cust_csrf!)
      .send({
        currentPassword: 'amina-dar-matchday-passphrase-2026',
        newPassword: 'amina-updated-secure-passphrase-2026',
      });
    expect(pwChange.status).toBe(200);
    jarA = { ...jarA, ...extractCookies(pwChange.headers['set-cookie']) };

    // Device 2 MUST now be revoked (401), while rotated Device 1 remains active (200)
    const dev2Check = await request(baseUrl)
      .get('/api/v1/auth/customer/me')
      .set('Cookie', formatCookieHeader(secondDeviceJarA));
    expect(dev2Check.status).toBe(401);

    const dev1Check = await request(baseUrl)
      .get('/api/v1/auth/customer/me')
      .set('Cookie', formatCookieHeader(jarA));
    expect(dev1Check.status).toBe(200);

    // Customer A session CANNOT access any administrative endpoint (strict domain separation)
    const crossDomainAdmin = await request(baseUrl)
      .get('/api/v1/admin/roles')
      .set('Cookie', formatCookieHeader(jarA));
    expect(crossDomainAdmin.status).toBe(401);

    // Staff session CANNOT access customer account endpoints (strict domain separation)
    const crossDomainCust = await request(baseUrl)
      .get('/api/v1/account/overview')
      .set('Cookie', formatCookieHeader(ownerJar));
    expect(crossDomainCust.status).toBe(401);

    // Logout Customer A -> session immediately invalidated
    const logoutA = await request(baseUrl)
      .post('/api/v1/auth/customer/logout')
      .set('Origin', STORE_ORIGIN)
      .set('Cookie', formatCookieHeader(jarA))
      .set('X-CSRF-Token', jarA.jtz_cust_csrf!);
    expect(logoutA.status).toBe(204);

    const afterLogoutA = await request(baseUrl)
      .get('/api/v1/auth/customer/me')
      .set('Cookie', formatCookieHeader(jarA));
    expect(afterLogoutA.status).toBe(401);
  });

  it('enforces the Explicit Multi-Actor Authorization Regression Matrix, Location Scopes, Escalation & CSRF/Origin', async () => {
    // Helper to invite + accept + enroll MFA (if required) for a test staff persona
    async function onboardStaffPersona(params: {
      firstName: string;
      lastName: string;
      email: string;
      roleId: string;
      locationAccessMode: 'all' | 'selected';
      assignedLocationIds: string[];
      primaryLocationId: string;
    }) {
      const invRes = await request(baseUrl)
        .post('/api/v1/admin/staff/invitations')
        .set('Origin', ADMIN_ORIGIN)
        .set('Cookie', formatCookieHeader(ownerJar))
        .set('X-CSRF-Token', ownerJar.jtz_staff_csrf!)
        .send(params);
      expect(invRes.status).toBe(201);

      const outbox = await request(baseUrl).get(
        `/api/v1/dev/testing/outbox?destination=${encodeURIComponent(params.email)}&template=staff_invitation`,
      );
      const token = outbox.body.items[0].token as string;

      const valRes = await request(baseUrl)
        .post('/api/v1/auth/staff/invitations/validate')
        .set('Origin', ADMIN_ORIGIN)
        .send({ token });
      expect(valRes.status).toBe(200);
      expect(valRes.body.valid).toBe(true);

      const acceptRes = await request(baseUrl)
        .post('/api/v1/auth/staff/invitations/accept')
        .set('Origin', ADMIN_ORIGIN)
        .send({
          token,
          password: `${params.firstName.toLowerCase()}-persona-passphrase-2026`,
        });
      expect(acceptRes.status).toBe(200);
      let jar = extractCookies(acceptRes.headers['set-cookie']);
      let staffId = acceptRes.body.staff?.id ?? acceptRes.body.preauthStaff?.id;

      if (acceptRes.body.status === 'mfa_enrollment_required') {
        const enroll = await request(baseUrl)
          .post('/api/v1/auth/staff/mfa/enroll')
          .set('Origin', ADMIN_ORIGIN)
          .set('Cookie', formatCookieHeader(jar))
          .set('X-CSRF-Token', jar.jtz_staff_csrf!)
          .send({});
        const totp = new OTPAuth.TOTP({
          issuer: 'JerseyTZ Admin',
          label: params.email,
          algorithm: 'SHA1',
          digits: 6,
          period: 30,
          secret: OTPAuth.Secret.fromBase32(enroll.body.manualSetupKey as string),
        });
        const confirm = await request(baseUrl)
          .post('/api/v1/auth/staff/mfa/enroll/confirm')
          .set('Origin', ADMIN_ORIGIN)
          .set('Cookie', formatCookieHeader(jar))
          .set('X-CSRF-Token', jar.jtz_staff_csrf!)
          .send({ code: totp.generate() });
        expect(confirm.status).toBe(200);
        jar = { ...jar, ...extractCookies(confirm.headers['set-cookie']) };
        staffId = confirm.body.staff.id;
      }

      return { staffId: staffId as string, jar };
    }

    const supportStaff = await onboardStaffPersona({
      firstName: 'Halima',
      lastName: 'Support',
      email: 'halima.support@jerseytz.co.tz',
      roleId: 'role-customer-support',
      locationAccessMode: 'selected',
      assignedLocationIds: ['dev-main'],
      primaryLocationId: 'dev-main',
    });

    const inventoryStaff = await onboardStaffPersona({
      firstName: 'Daudi',
      lastName: 'Stock',
      email: 'daudi.inventory@jerseytz.co.tz',
      roleId: 'role-inventory-manager',
      locationAccessMode: 'selected',
      assignedLocationIds: ['dev-main'],
      primaryLocationId: 'dev-main',
    });

    const adminStaff = await onboardStaffPersona({
      firstName: 'Zainab',
      lastName: 'Admin',
      email: 'zainab.admin@jerseytz.co.tz',
      roleId: 'role-admin',
      locationAccessMode: 'all',
      assignedLocationIds: ['dev-main', 'arusha-branch'],
      primaryLocationId: 'dev-main',
    });

    // 1. Unauthenticated visitor -> 401 across admin & account endpoints
    expect((await request(baseUrl).get('/api/v1/admin/permissions')).status).toBe(401);
    expect((await request(baseUrl).get('/api/v1/admin/roles')).status).toBe(401);
    expect((await request(baseUrl).get('/api/v1/admin/staff')).status).toBe(401);
    expect((await request(baseUrl).get('/api/v1/admin/security/audit-events')).status).toBe(401);

    // 2. Customer Support persona -> 200 on own sessions, 403 on roles, staff, security policy, audit events
    expect(
      (
        await request(baseUrl)
          .get('/api/v1/admin/me/sessions')
          .set('Cookie', formatCookieHeader(supportStaff.jar))
      ).status,
    ).toBe(200);
    expect(
      (
        await request(baseUrl)
          .get('/api/v1/admin/roles')
          .set('Cookie', formatCookieHeader(supportStaff.jar))
      ).status,
    ).toBe(403);
    expect(
      (
        await request(baseUrl)
          .get('/api/v1/admin/staff')
          .set('Cookie', formatCookieHeader(supportStaff.jar))
      ).status,
    ).toBe(403);
    expect(
      (
        await request(baseUrl)
          .get('/api/v1/admin/security/policy')
          .set('Cookie', formatCookieHeader(supportStaff.jar))
      ).status,
    ).toBe(403);
    expect(
      (
        await request(baseUrl)
          .get('/api/v1/admin/security/audit-events')
          .set('Cookie', formatCookieHeader(supportStaff.jar))
      ).status,
    ).toBe(403);

    // 3. Inventory-scoped persona -> 200 on assigned 'dev-main', 403 LOCATION_SCOPE_DENIED on 'arusha-branch'
    const allowedLoc = await request(baseUrl)
      .get('/api/v1/admin/staff/locations/dev-main/access-check')
      .set('Cookie', formatCookieHeader(inventoryStaff.jar));
    expect(allowedLoc.status).toBe(200);

    const deniedLoc = await request(baseUrl)
      .get('/api/v1/admin/staff/locations/arusha-branch/access-check')
      .set('Cookie', formatCookieHeader(inventoryStaff.jar));
    expect(deniedLoc.status).toBe(403);
    expect(deniedLoc.body.code).toBe('LOCATION_SCOPE_DENIED');

    // 4. Administrator (non-owner) -> 200 on staff/roles, 403 when attempting Store Owner escalation or suspending Owner
    expect(
      (
        await request(baseUrl)
          .get('/api/v1/admin/staff')
          .set('Cookie', formatCookieHeader(adminStaff.jar))
      ).status,
    ).toBe(200);

    const escalateInvite = await request(baseUrl)
      .post('/api/v1/admin/staff/invitations')
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(adminStaff.jar))
      .set('X-CSRF-Token', adminStaff.jar.jtz_staff_csrf!)
      .send({
        firstName: 'Escalated',
        lastName: 'Owner',
        email: 'escalated@jerseytz.co.tz',
        roleId: 'role-owner',
      });
    expect(escalateInvite.status).toBe(403);

    const suspendOwnerAttempt = await request(baseUrl)
      .post(`/api/v1/admin/staff/${ownerStaffId}/suspend`)
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(adminStaff.jar))
      .set('X-CSRF-Token', adminStaff.jar.jtz_staff_csrf!)
      .send({ reason: 'Illegal owner suspension attempt' });
    expect(suspendOwnerAttempt.status).toBe(403);

    // 5. CSRF & Cross-Origin Forgery Defenses
    const missingCsrf = await request(baseUrl)
      .patch('/api/v1/admin/me/profile')
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(ownerJar))
      .send({ firstName: 'Kenneth', lastName: 'Simon' });
    expect(missingCsrf.status).toBe(403);
    expect(missingCsrf.body.code).toBe('CSRF_TOKEN_INVALID');

    const evilOrigin = await request(baseUrl)
      .patch('/api/v1/admin/me/profile')
      .set('Origin', 'https://evil-attacker.example')
      .set('Cookie', formatCookieHeader(ownerJar))
      .set('X-CSRF-Token', ownerJar.jtz_staff_csrf!)
      .send({ firstName: 'Kenneth', lastName: 'Simon' });
    expect(evilOrigin.status).toBe(403);

    // 6. Custom role lifecycle: create -> assign -> delete-in-use (409) -> unassign -> delete (204)
    const customRole = await request(baseUrl)
      .post('/api/v1/admin/roles')
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(ownerJar))
      .set('X-CSRF-Token', ownerJar.jtz_staff_csrf!)
      .send({
        name: 'Temporary Pop-up Desk',
        description: 'Limited order read role',
        locationScope: 'selected',
        permissions: ['orders.read'],
      });
    expect(customRole.status).toBe(201);
    const customRoleId = customRole.body.id as string;

    // Assign to supportStaff -> attempting to delete in-use role MUST return 409
    const assignCustom = await request(baseUrl)
      .put(`/api/v1/admin/staff/${supportStaff.staffId}/roles`)
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(ownerJar))
      .set('X-CSRF-Token', ownerJar.jtz_staff_csrf!)
      .send({
        primaryRoleId: 'role-customer-support',
        additionalRoleIds: [customRoleId],
      });
    expect(assignCustom.status).toBe(200);

    const deleteInUse = await request(baseUrl)
      .delete(`/api/v1/admin/roles/${customRoleId}`)
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(ownerJar))
      .set('X-CSRF-Token', ownerJar.jtz_staff_csrf!);
    expect(deleteInUse.status).toBe(409);

    // Unassign -> delete succeeds (204)
    await request(baseUrl)
      .put(`/api/v1/admin/staff/${supportStaff.staffId}/roles`)
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(ownerJar))
      .set('X-CSRF-Token', ownerJar.jtz_staff_csrf!)
      .send({
        primaryRoleId: 'role-customer-support',
        additionalRoleIds: [],
      });

    const deleteUnused = await request(baseUrl)
      .delete(`/api/v1/admin/roles/${customRoleId}`)
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(ownerJar))
      .set('X-CSRF-Token', ownerJar.jtz_staff_csrf!);
    expect(deleteUnused.status).toBe(204);

    // 7. Suspending staff immediately revokes active sessions & blocks subsequent requests
    const suspendSupport = await request(baseUrl)
      .post(`/api/v1/admin/staff/${supportStaff.staffId}/suspend`)
      .set('Origin', ADMIN_ORIGIN)
      .set('Cookie', formatCookieHeader(ownerJar))
      .set('X-CSRF-Token', ownerJar.jtz_staff_csrf!)
      .send({ reason: 'End of seasonal contract' });
    expect(suspendSupport.status).toBe(200);

    const suspendedSessionCheck = await request(baseUrl)
      .get('/api/v1/admin/me/sessions')
      .set('Cookie', formatCookieHeader(supportStaff.jar));
    expect([401, 403]).toContain(suspendedSessionCheck.status);

    // 8. Verify 88 permissions and audit events via Owner
    const permsRes = await request(baseUrl)
      .get('/api/v1/admin/permissions')
      .set('Cookie', formatCookieHeader(ownerJar));
    expect(permsRes.status).toBe(200);
    expect(permsRes.body.permissions).toHaveLength(88);
    expect(permsRes.body.total).toBe(88);

    const auditRes = await request(baseUrl)
      .get('/api/v1/admin/security/audit-events?limit=20')
      .set('Cookie', formatCookieHeader(ownerJar));
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.items.length).toBeGreaterThan(5);
    expect(JSON.stringify(auditRes.body)).not.toContain('passphrase');
  });

  it('enforces authentication rate limiting / account lockout (429) on repeated failed logins', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const res = await request(baseUrl)
        .post('/api/v1/auth/staff/login')
        .set('Origin', ADMIN_ORIGIN)
        .set('X-Forwarded-For', '203.0.113.77')
        .send({
          email: 'brute.force.target@jerseytz.co.tz',
          password: 'wrong-passphrase-attempt',
        });
      statuses.push(res.status);
      if (res.status === 429) break;
    }
    expect(statuses).toContain(429);
  });
});
