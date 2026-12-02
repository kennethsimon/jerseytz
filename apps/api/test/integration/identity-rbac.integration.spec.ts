import 'reflect-metadata';
import type { AddressInfo } from 'node:net';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureNestApplication } from '../../src/bootstrap.js';
import { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import { PermissionsSyncService } from '../../src/modules/permissions/permissions-sync.service.js';
import { IdentityCryptoService } from '../../src/modules/sessions/crypto.service.js';
import {
  startIsolatedTestPostgres,
  type IsolatedPostgresHandle,
} from '../helpers/ephemeral-postgres.js';
import { startIsolatedTestRedis, type IsolatedRedisHandle } from '../helpers/ephemeral-redis.js';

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

describe('Phase 12.2 — Real PostgreSQL 16 Identity, MFA & RBAC Concurrency Integration Suite', () => {
  let pg: IsolatedPostgresHandle;
  let redis: IsolatedRedisHandle;
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let crypto: IdentityCryptoService;
  let permsSync: PermissionsSyncService;
  let baseUrl: string;

  const STAFF_ORIGIN = 'http://127.0.0.1:3001';
  const STORE_ORIGIN = 'http://127.0.0.1:3000';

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
          MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
          AUTH_CHALLENGE_HMAC_SECRET: 'pg16-integration-challenge-hmac-secret-2026-tz',
          ENABLE_DEV_AUTH_SANDBOX: 'true',
          RATE_LIMIT_WINDOW_MS: '60000',
          RATE_LIMIT_MAX_REQUESTS: '500',
          SWAGGER_ENABLED: 'false',
          LOG_LEVEL: 'silent',
        },
      }),
      { bufferLogs: true, bodyParser: false },
    );

    configureNestApplication(app);
    await app.listen(0, '127.0.0.1');
    const port = (app.getHttpServer().address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;

    prisma = app.get(PrismaService);
    crypto = app.get(IdentityCryptoService);
    permsSync = app.get(PermissionsSyncService);
    await permsSync.syncCanonicalPermissionsAndRoles();
  }, 60_000);

  afterAll(async () => {
    if (app) await app.close();
    await Promise.all([
      pg ? pg.cleanup() : Promise.resolve(),
      redis ? redis.cleanup() : Promise.resolve(),
    ]);
  }, 30_000);

  async function createAuthenticatedOwner(email: string, password: string) {
    const passwordHash = await crypto.hashPassword(password);
    const staff = await prisma.staffMemberRecord.create({
      data: {
        firstName: 'Co',
        lastName: 'Owner',
        email,
        normalizedEmail: email.toLowerCase(),
        jobTitle: 'Founder',
        department: 'Executive',
        status: 'active',
        isOwner: true,
        locationScopeMode: 'all',
        primaryLocationCode: 'dev-main',
        credential: { create: { passwordHash } },
        roleAssignments: { create: { roleId: 'role-owner', isPrimary: true } },
      },
    });

    const loginRes = await request(baseUrl)
      .post('/api/v1/auth/staff/login')
      .set('Origin', STAFF_ORIGIN)
      .send({ email, password });
    expect(loginRes.status).toBe(200);
    const jar = extractCookies(loginRes.headers['set-cookie']);

    const enrollRes = await request(baseUrl)
      .post('/api/v1/auth/staff/mfa/enroll')
      .set('Origin', STAFF_ORIGIN)
      .set('Cookie', formatCookieHeader(jar))
      .set('X-CSRF-Token', jar.jtz_staff_csrf!)
      .send({});
    expect(enrollRes.status).toBe(200);

    const secret = enrollRes.body.manualSetupKey as string;
    expect(secret).toBeTruthy();
    const totp = new OTPAuth.TOTP({
      issuer: 'JerseyTZ Admin',
      label: email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secret),
    });
    const code = totp.generate();

    const confirmRes = await request(baseUrl)
      .post('/api/v1/auth/staff/mfa/enroll/confirm')
      .set('Origin', STAFF_ORIGIN)
      .set('Cookie', formatCookieHeader(jar))
      .set('X-CSRF-Token', jar.jtz_staff_csrf!)
      .send({ code });
    expect(confirmRes.status).toBe(200);

    const fullJar = { ...jar, ...extractCookies(confirmRes.headers['set-cookie']) };
    return {
      staffId: staff.id,
      jar: fullJar,
      totp,
      recoveryCodes: confirmRes.body.recoveryCodes as string[],
    };
  }

  it('enforces PostgreSQL CHECK constraint requiring at least one normalized login identifier on customers', async () => {
    await expect(
      prisma.customer.create({
        data: {
          firstName: 'Missing',
          lastName: 'Identifier',
          normalizedEmail: null,
          normalizedPhone: null,
        },
      }),
    ).rejects.toThrow();
  });

  it('enforces partial unique index on pending staff invitations while allowing re-invite after revocation', async () => {
    const tok1 = crypto.generateOpaqueToken(32);
    const inv1 = await prisma.staffInvitationRecord.create({
      data: {
        reference: 'INV-TEST-0001',
        tokenDigest: tok1.tokenDigest,
        email: 'salim.invite@jerseytz.co.tz',
        normalizedEmail: 'salim.invite@jerseytz.co.tz',
        firstName: 'Salim',
        lastName: 'Mtui',
        roleId: 'role-sales-rep',
        status: 'pending',
        expiresAt: new Date(Date.now() + 3600_000),
        resendAvailableAt: new Date(),
      },
    });

    const tok2 = crypto.generateOpaqueToken(32);
    await expect(
      prisma.staffInvitationRecord.create({
        data: {
          reference: 'INV-TEST-0002',
          tokenDigest: tok2.tokenDigest,
          email: 'SALIM.INVITE@jerseytz.co.tz',
          normalizedEmail: 'salim.invite@jerseytz.co.tz',
          firstName: 'Salim',
          lastName: 'Duplicate',
          roleId: 'role-sales-rep',
          status: 'pending',
          expiresAt: new Date(Date.now() + 3600_000),
          resendAvailableAt: new Date(),
        },
      }),
    ).rejects.toThrow();

    await prisma.staffInvitationRecord.update({
      where: { id: inv1.id },
      data: { status: 'revoked', revokedAt: new Date() },
    });

    const inv2 = await prisma.staffInvitationRecord.create({
      data: {
        reference: 'INV-TEST-0003',
        tokenDigest: tok2.tokenDigest,
        email: 'salim.invite@jerseytz.co.tz',
        normalizedEmail: 'salim.invite@jerseytz.co.tz',
        firstName: 'Salim',
        lastName: 'Reinvited',
        roleId: 'role-sales-rep',
        status: 'pending',
        expiresAt: new Date(Date.now() + 3600_000),
        resendAvailableAt: new Date(),
      },
    });
    expect(inv2.status).toBe('pending');
  });

  it('resolves concurrent duplicate customer registrations atomically without 500 errors', async () => {
    const attempts = Array.from({ length: 6 }, (_, i) =>
      request(baseUrl)
        .post('/api/v1/auth/customer/register')
        .set('Origin', STORE_ORIGIN)
        .set('X-Forwarded-For', `10.10.1.${i + 1}`)
        .send({
          firstName: 'Baraka',
          lastName: 'Msuya',
          email: `baraka.unique.${i}@jerseytz.co.tz`,
          phone: i % 2 === 0 ? '0719 888 777' : '+255719888777',
          password: 'baraka-simba-matchday-passphrase-2026',
          acceptedPolicies: { termsVersion: '1.0', privacyVersion: '1.0' },
          marketingConsent: false,
        }),
    );

    const results = await Promise.all(attempts);
    const accepted = results.filter(r => r.status === 202);
    const serverErrors = results.filter(r => r.status >= 500);

    // Enumeration-safe registration returns 202 Accepted on all concurrent attempts while
    // PostgreSQL unique constraints guarantee strictly 1 persisted customer row!
    expect(serverErrors).toHaveLength(0);
    expect(accepted).toHaveLength(6);

    const count = await prisma.customer.count({
      where: { normalizedPhone: '+255719888777' },
    });
    expect(count).toBe(1);
  });

  it('enforces single-use atomic OTP consumption and single-use password reset token consumption under concurrency', async () => {
    const regRes = await request(baseUrl)
      .post('/api/v1/auth/customer/register')
      .set('Origin', STORE_ORIGIN)
      .send({
        firstName: 'Neema',
        lastName: 'Kweka',
        email: 'neema.race@jerseytz.co.tz',
        phone: '+255714222333',
        password: 'neema-initial-passphrase-2026',
        acceptedPolicies: { termsVersion: '1.0', privacyVersion: '1.0' },
        marketingConsent: true,
      });
    expect(regRes.status).toBe(202);
    const jar = extractCookies(regRes.headers['set-cookie']);

    const outboxRes = await request(baseUrl).get(
      '/api/v1/dev/testing/outbox?destination=neema.race@jerseytz.co.tz',
    );
    const otpCode = outboxRes.body.items[0].code as string;
    expect(otpCode).toMatch(/^\d{6}$/);

    // 5 parallel OTP confirmations -> exactly 1 succeeds (200), 4 fail (400/409)
    const confirmRaces = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        request(baseUrl)
          .post('/api/v1/auth/customer/verification/confirm')
          .set('Origin', STORE_ORIGIN)
          .set('X-Forwarded-For', `10.20.1.${idx + 1}`)
          .set('Cookie', formatCookieHeader(jar))
          .set('X-CSRF-Token', jar.jtz_cust_csrf!)
          .send({ code: otpCode }),
      ),
    );
    const confirmedWinners = confirmRaces.filter(r => r.status === 200);
    const confirmedLosers = confirmRaces.filter(r => r.status === 400 || r.status === 409);
    expect(confirmedWinners).toHaveLength(1);
    expect(confirmedLosers).toHaveLength(4);

    // Establish an active session before password reset to verify revocation
    const sessionJar = extractCookies(confirmedWinners[0]!.headers['set-cookie']);
    const meBefore = await request(baseUrl)
      .get('/api/v1/auth/customer/me')
      .set('Cookie', formatCookieHeader(sessionJar));
    expect(meBefore.status).toBe(200);
    expect(meBefore.body.customer.email).toBe('neema.race@jerseytz.co.tz');

    // Initiate password forgot -> verify recovery OTP -> get single-use recovery cookie -> fire 5 parallel resets
    const forgotRes = await request(baseUrl)
      .post('/api/v1/auth/customer/password/forgot')
      .set('Origin', STORE_ORIGIN)
      .send({ identifier: 'neema.race@jerseytz.co.tz' });
    expect(forgotRes.status).toBe(200);
    const recChallengeJar = extractCookies(forgotRes.headers['set-cookie']);

    const outboxRecovery = await request(baseUrl).get(
      '/api/v1/dev/testing/outbox?destination=neema.race@jerseytz.co.tz&template=customer_password_recovery',
    );
    const recoveryOtp = outboxRecovery.body.items[0].code as string;
    expect(recoveryOtp).toMatch(/^\d{6}$/);

    const verifyRecRes = await request(baseUrl)
      .post('/api/v1/auth/customer/verification/confirm')
      .set('Origin', STORE_ORIGIN)
      .set('Cookie', formatCookieHeader(recChallengeJar))
      .set('X-CSRF-Token', recChallengeJar.jtz_cust_csrf!)
      .send({ code: recoveryOtp });
    expect(verifyRecRes.status).toBe(200);
    const recGrantJar = {
      ...recChallengeJar,
      ...extractCookies(verifyRecRes.headers['set-cookie']),
    };

    const resetRaces = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        request(baseUrl)
          .post('/api/v1/auth/customer/password/reset')
          .set('Origin', STORE_ORIGIN)
          .set('X-Forwarded-For', `10.30.1.${idx + 1}`)
          .set('Cookie', formatCookieHeader(recGrantJar))
          .set('X-CSRF-Token', recGrantJar.jtz_cust_csrf!)
          .send({
            password: 'neema-rotated-passphrase-after-reset-2026',
          }),
      ),
    );
    expect(resetRaces.filter(r => r.status === 204)).toHaveLength(1);
    expect(resetRaces.filter(r => r.status === 400 || r.status === 409)).toHaveLength(4);

    // Prior session MUST now be revoked (401 UNAUTHORIZED)!
    const meAfter = await request(baseUrl)
      .get('/api/v1/auth/customer/me')
      .set('Cookie', formatCookieHeader(sessionJar));
    expect(meAfter.status).toBe(401);
  });

  it('enforces single-use staff invitation acceptance under 6 concurrent requests', async () => {
    const owner = await createAuthenticatedOwner(
      'owner.inviter@jerseytz.co.tz',
      'owner-inviter-passphrase-2026',
    );

    const inviteRes = await request(baseUrl)
      .post('/api/v1/admin/staff/invitations')
      .set('Origin', STAFF_ORIGIN)
      .set('Cookie', formatCookieHeader(owner.jar))
      .set('X-CSRF-Token', owner.jar.jtz_staff_csrf!)
      .send({
        firstName: 'Juma',
        lastName: 'Bakari',
        email: 'juma.concurrent@jerseytz.co.tz',
        jobTitle: 'Fulfillment Officer',
        department: 'Fulfillment',
        roleId: 'role-fulfillment-officer',
        locationAccessMode: 'selected',
        assignedLocationIds: ['dev-main'],
        primaryLocationId: 'dev-main',
      });
    expect(inviteRes.status).toBe(201);

    const outboxRes = await request(baseUrl).get(
      '/api/v1/dev/testing/outbox?destination=juma.concurrent@jerseytz.co.tz&template=staff_invitation',
    );
    const inviteToken = outboxRes.body.items[0].token as string;
    expect(inviteToken).toBeTruthy();

    const acceptRaces = await Promise.all(
      Array.from({ length: 6 }, (_, idx) =>
        request(baseUrl)
          .post('/api/v1/auth/staff/invitations/accept')
          .set('Origin', STAFF_ORIGIN)
          .set('X-Forwarded-For', `10.40.1.${idx + 1}`)
          .send({
            token: inviteToken,
            password: 'juma-fulfillment-passphrase-2026',
          }),
      ),
    );

    const winners = acceptRaces.filter(r => r.status === 200);
    const losers = acceptRaces.filter(r => r.status === 400 || r.status === 409);
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(5);

    const staffCount = await prisma.staffMemberRecord.count({
      where: { normalizedEmail: 'juma.concurrent@jerseytz.co.tz' },
    });
    expect(staffCount).toBe(1);
  });

  it('prevents zero-owner state when two Store Owners concurrently suspend each other (Serializable + FOR UPDATE)', async () => {
    await prisma.staffMemberRecord.updateMany({
      where: { isOwner: true },
      data: { status: 'suspended' },
    });

    const ownerA = await createAuthenticatedOwner(
      'coowner.alpha@jerseytz.co.tz',
      'alpha-coowner-passphrase-2026',
    );
    const ownerB = await createAuthenticatedOwner(
      'coowner.beta@jerseytz.co.tz',
      'beta-coowner-passphrase-2026',
    );

    const [resAB, resBA] = await Promise.all([
      request(baseUrl)
        .post(`/api/v1/admin/staff/${ownerB.staffId}/suspend`)
        .set('Origin', STAFF_ORIGIN)
        .set('Cookie', formatCookieHeader(ownerA.jar))
        .set('X-CSRF-Token', ownerA.jar.jtz_staff_csrf!)
        .send({ reason: 'Concurrent mutual suspension race A->B' }),
      request(baseUrl)
        .post(`/api/v1/admin/staff/${ownerA.staffId}/suspend`)
        .set('Origin', STAFF_ORIGIN)
        .set('Cookie', formatCookieHeader(ownerB.jar))
        .set('X-CSRF-Token', ownerB.jar.jtz_staff_csrf!)
        .send({ reason: 'Concurrent mutual suspension race B->A' }),
    ]);

    const activeOwnersAfterRace = await prisma.staffMemberRecord.findMany({
      where: { isOwner: true, status: 'active' },
    });
    expect(activeOwnersAfterRace.length).toBeGreaterThanOrEqual(1);
    expect([resAB.status, resBA.status]).not.toEqual([200, 200]);

    if (activeOwnersAfterRace.length === 1) {
      const survivor = activeOwnersAfterRace[0]!.id === ownerA.staffId ? ownerA : ownerB;
      const demoteRes = await request(baseUrl)
        .put(`/api/v1/admin/staff/${survivor.staffId}/roles`)
        .set('Origin', STAFF_ORIGIN)
        .set('Cookie', formatCookieHeader(survivor.jar))
        .set('X-CSRF-Token', survivor.jar.jtz_staff_csrf!)
        .send({ primaryRoleId: 'role-admin' });
      expect([403, 409]).toContain(demoteRes.status);
    }
  });

  it('enforces single-use MFA recovery code consumption under concurrent pre-auth attempts', async () => {
    const owner = await createAuthenticatedOwner(
      'recovery.race@jerseytz.co.tz',
      'recovery-race-passphrase-2026',
    );
    const singleRecoveryCode = owner.recoveryCodes[0]!;

    const preauthJars: Array<Record<string, string>> = [];
    for (let i = 0; i < 4; i++) {
      const loginRes = await request(baseUrl)
        .post('/api/v1/auth/staff/login')
        .set('Origin', STAFF_ORIGIN)
        .set('X-Forwarded-For', `10.60.1.${i + 1}`)
        .send({
          email: 'recovery.race@jerseytz.co.tz',
          password: 'recovery-race-passphrase-2026',
        });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.status).toBe('mfa_challenge_required');
      preauthJars.push(extractCookies(loginRes.headers['set-cookie']));
    }

    const races = await Promise.all(
      preauthJars.map((jar, idx) =>
        request(baseUrl)
          .post('/api/v1/auth/staff/mfa/recovery')
          .set('Origin', STAFF_ORIGIN)
          .set('X-Forwarded-For', `10.60.2.${idx + 1}`)
          .set('Cookie', formatCookieHeader(jar))
          .set('X-CSRF-Token', jar.jtz_staff_csrf!)
          .send({ recoveryCode: singleRecoveryCode }),
      ),
    );

    expect(races.filter(r => r.status === 200)).toHaveLength(1);
    expect(races.filter(r => r.status === 401 || r.status === 409)).toHaveLength(3);
  });

  it('preserves custom roles and append-only audit events across repeated permission syncs', async () => {
    const owner = await createAuthenticatedOwner(
      'sync.owner@jerseytz.co.tz',
      'sync-owner-passphrase-2026',
    );

    const createRoleRes = await request(baseUrl)
      .post('/api/v1/admin/roles')
      .set('Origin', STAFF_ORIGIN)
      .set('Cookie', formatCookieHeader(owner.jar))
      .set('X-CSRF-Token', owner.jar.jtz_staff_csrf!)
      .send({
        name: 'Dar Dispatch Supervisor',
        description: 'Custom dispatch & inventory check role',
        locationScope: 'selected',
        permissions: ['orders.read', 'fulfillment.read', 'inventory.read'],
      });
    expect(createRoleRes.status).toBe(201);
    const customRoleId = createRoleRes.body.id as string;

    const syncResult = await permsSync.syncCanonicalPermissionsAndRoles();
    expect(syncResult.permissionCount).toBe(88);
    expect(syncResult.systemRoleCount).toBe(12);

    const fetchedRole = await request(baseUrl)
      .get(`/api/v1/admin/roles/${customRoleId}`)
      .set('Cookie', formatCookieHeader(owner.jar));
    expect(fetchedRole.status).toBe(200);
    expect(fetchedRole.body.name).toBe('Dar Dispatch Supervisor');
    expect(fetchedRole.body.permissions).toEqual(
      expect.arrayContaining(['orders.read', 'fulfillment.read', 'inventory.read']),
    );

    const auditEventsCount = await prisma.securityAuditEvent.count();
    expect(auditEventsCount).toBeGreaterThan(5);
  });
});
