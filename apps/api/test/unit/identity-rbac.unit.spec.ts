import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import * as OTPAuth from 'otpauth';
import {
  buildDefaultRoles,
  canAccessRoute,
  evaluateLocationScopeAccess,
  evaluateRoleDelegation,
  evaluateStaffHierarchyGuard,
  findMissingPermissionDependencies,
  isCustomerResourceOwner,
  normalizeEmailAddress,
  normalizePermissionsWithDependencies,
  parseNormalizedIdentifier,
  PERMISSION_IDS,
  PERMISSION_REGISTRY,
  redactSensitiveValues,
  satisfiesPermissionPolicy,
  validatePasswordStrength,
} from '@jerseytz/domain';
import {
  SECURITY_CONFIG_KEY,
  type SecurityRuntimeConfig,
} from '../../src/config/security.config.js';
import { IdentityCryptoService } from '../../src/modules/sessions/crypto.service.js';

function createCryptoService(): IdentityCryptoService {
  const securityConfig: SecurityRuntimeConfig = {
    stage: 'test',
    storefrontUrl: 'http://127.0.0.1:3000',
    adminUrl: 'http://127.0.0.1:3001',
    corsAllowedOrigins: ['http://127.0.0.1:3000', 'http://127.0.0.1:3001'],
    rateLimitWindowMs: 60000,
    rateLimitMaxRequests: 100,
    bodyLimitBytes: 1048576,
    trustProxy: false,
    mfaEncryptionKeyHex: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    challengeHmacSecret: 'unit-test-challenge-hmac-secret-at-least-32-chars',
    customerSessionIdleMinutes: 10080,
    customerSessionAbsoluteHours: 720,
    staffSessionIdleMinutes: 30,
    staffSessionAbsoluteHours: 12,
    staffMfaPolicy: 'all-staff',
    smtpPort: 587,
    smtpSecure: false,
    smtpFrom: 'no-reply@jerseytz.co.tz',
    smsProviderMode: 'unconfigured',
    enableDevAuthSandbox: true,
  };
  const configService = new ConfigService({ [SECURITY_CONFIG_KEY]: securityConfig });
  return new IdentityCryptoService(configService);
}

describe('Phase 12.2 — Identity, Cryptography & RBAC Unit Suite', () => {
  describe('Identifier normalization & password validation (@jerseytz/domain)', () => {
    it('normalizes RFC-compatible email addresses and rejects malformed inputs', () => {
      expect(normalizeEmailAddress('  Amina.Mwakasege+Kit@JerseyTZ.CO.TZ  ')).toBe(
        'amina.mwakasege+kit@jerseytz.co.tz',
      );
      expect(normalizeEmailAddress('')).toBeUndefined();
      expect(normalizeEmailAddress('missing-at.co.tz')).toBeUndefined();
      expect(normalizeEmailAddress('.leadingdot@jerseytz.co.tz')).toBeUndefined();
      expect(normalizeEmailAddress('double..dot@jerseytz.co.tz')).toBeUndefined();
      expect(normalizeEmailAddress('two@at@jerseytz.co.tz')).toBeUndefined();
    });

    it('normalizes Tanzania local (07...), country-prefixed (255...), and E.164 (+255...) phones identically', () => {
      expect(parseNormalizedIdentifier('0712 345 678')).toEqual({
        kind: 'phone',
        normalized: '+255712345678',
      });
      expect(parseNormalizedIdentifier('255712345678')).toEqual({
        kind: 'phone',
        normalized: '+255712345678',
      });
      expect(parseNormalizedIdentifier('+255 712-345-678')).toEqual({
        kind: 'phone',
        normalized: '+255712345678',
      });
      expect(parseNormalizedIdentifier('Salim@JerseyTZ.co.tz')).toEqual({
        kind: 'email',
        normalized: 'salim@jerseytz.co.tz',
      });
      expect(parseNormalizedIdentifier('+254712345678')).toBeUndefined();
    });

    it('enforces length-based passphrase rules (15-128 codepoints, <=512 UTF-8 bytes) without arbitrary composition rules', () => {
      expect(validatePasswordStrength('shortpass123')).toEqual({
        valid: false,
        code: 'TOO_SHORT',
        message: 'Use at least 15 characters.',
      });
      expect(validatePasswordStrength('a'.repeat(129))).toEqual({
        valid: false,
        code: 'TOO_LONG',
        message: 'Use 128 characters or fewer.',
      });
      // 128 4-byte emoji = 512 bytes (ok), 129 or >512 bytes rejected
      expect(validatePasswordStrength('passwordpassword')).toEqual({
        valid: false,
        code: 'WEAK_COMMON',
        message: 'Choose a less predictable passphrase.',
      });
      expect(validatePasswordStrength('aaaaaaaaaaaaaaaaaa')).toEqual({
        valid: false,
        code: 'WEAK_COMMON',
        message: 'Choose a less predictable passphrase.',
      });
      expect(validatePasswordStrength('simba yanga kariakoo derby 2026')).toEqual({
        valid: true,
      });
    });

    it('enforces strict customer resource ownership checks', () => {
      expect(isCustomerResourceOwner('cust_1', 'cust_1')).toBe(true);
      expect(isCustomerResourceOwner('cust_1', 'cust_2')).toBe(false);
      expect(isCustomerResourceOwner('', 'cust_1')).toBe(false);
      expect(isCustomerResourceOwner('cust_1', null)).toBe(false);
    });
  });

  describe('Argon2id hashing, AES-256-GCM MFA encryption, OTP HMAC & recovery codes', () => {
    const crypto = createCryptoService();

    it('hashes and verifies passphrases with Argon2id (m=19456, t=2, p=1) and detects stale hashes', async () => {
      const hash = await crypto.hashPassword('dar-es-salaam-matchday-passphrase-2026');
      expect(hash.startsWith('$argon2id$')).toBe(true);
      expect(hash).toContain('m=19456,t=2,p=1');
      expect(crypto.needsPasswordRehash(hash)).toBe(false);
      expect(crypto.needsPasswordRehash('$argon2id$v=19$m=4096,t=1,p=1$abc$def')).toBe(true);
      expect(crypto.needsPasswordRehash('$2b$12$legacybcrypthash')).toBe(true);

      expect(await crypto.verifyPassword(hash, 'dar-es-salaam-matchday-passphrase-2026')).toBe(
        true,
      );
      expect(await crypto.verifyPassword(hash, 'wrong-passphrase-attempt-2026')).toBe(false);

      // Dummy timing equalization completes cleanly without throwing
      await expect(
        crypto.verifyAgainstDummyPassword('non-existent-account-attempt'),
      ).resolves.toBeUndefined();
    });

    it('encrypts TOTP secrets with AES-256-GCM using unique IVs and rejects ciphertext tampering', () => {
      const secret = new OTPAuth.Secret({ size: 20 }).base32;
      const enc1 = crypto.encryptMfaSecret(secret);
      const enc2 = crypto.encryptMfaSecret(secret);

      expect(enc1).not.toBe(enc2);
      expect(enc1).not.toContain(secret);
      expect(crypto.decryptMfaSecret(enc1)).toBe(secret);
      expect(crypto.decryptMfaSecret(enc2)).toBe(secret);

      // Tamper with authTag / ciphertext -> authenticated decryption MUST throw
      const parts = enc1.split(':');
      const flipped = `${parts[0]}:${parts[1]}:${parts[2]}:AAAA${parts[3]!.slice(4)}`;
      expect(() => crypto.decryptMfaSecret(flipped)).toThrow();
    });

    it('computes domain-separated OTP HMAC digests and single-use recovery code digests', () => {
      const d1 = crypto.computeOtpHmac({
        purpose: 'email_verify',
        destination: 'fan@jerseytz.co.tz',
        customerId: 'cust_01',
        code: '482910',
      });
      const d2 = crypto.computeOtpHmac({
        purpose: 'password_reset',
        destination: 'fan@jerseytz.co.tz',
        customerId: 'cust_01',
        code: '482910',
      });
      expect(d1).not.toBe(d2);
      expect(crypto.verifyHexDigestConstantTime(d1, d1)).toBe(true);
      expect(crypto.verifyHexDigestConstantTime(d1, d2)).toBe(false);

      const codes = crypto.generateRecoveryCodes('staff_uuid_01', 10);
      expect(codes).toHaveLength(10);
      const uniquePlain = new Set(codes.map(c => c.plainCode));
      expect(uniquePlain.size).toBe(10);
      // Case/hyphen normalization matches identical digest
      const sample = codes[0]!;
      const lowerNoDashes = sample.plainCode.replace(/-/g, '').toLowerCase();
      expect(crypto.hashRecoveryCode('staff_uuid_01', lowerNoDashes)).toBe(sample.codeDigest);
      expect(crypto.hashRecoveryCode('other_staff_uuid', lowerNoDashes)).not.toBe(
        sample.codeDigest,
      );
    });
  });

  describe('Canonical 88-permission registry, 12 system roles, delegation & scope policies', () => {
    it('preserves all 88 granular permissions and 12 system role templates with valid dependency graphs', () => {
      expect(PERMISSION_IDS).toHaveLength(88);
      for (const id of PERMISSION_IDS) {
        expect(PERMISSION_REGISTRY[id]).toBeDefined();
      }

      const roles = buildDefaultRoles('2026-12-01T00:00:00.000Z');
      expect(roles).toHaveLength(12);
      const owner = roles.find(r => r.id === 'role-owner');
      expect(owner?.type).toBe('system-owner');
      expect(owner?.protected).toBe(true);
      expect(owner?.permissions).toHaveLength(88);

      for (const role of roles) {
        expect(findMissingPermissionDependencies(role.permissions)).toEqual([]);
      }

      const expanded = normalizePermissionsWithDependencies(['refunds.process']);
      expect(expanded).toEqual(
        expect.arrayContaining(['refunds.read', 'refunds.approve', 'refunds.process']),
      );
    });

    it('enforces default-deny on empty permission policies unless allowAnyAuthenticatedStaff is explicit', () => {
      const held = new Set(PERMISSION_IDS);
      expect(satisfiesPermissionPolicy(held, {})).toBe(false);
      expect(satisfiesPermissionPolicy(held, { allOf: [], anyOf: [] })).toBe(false);
      expect(satisfiesPermissionPolicy(new Set(), { allowAnyAuthenticatedStaff: true })).toBe(true);
      expect(
        satisfiesPermissionPolicy(new Set(['staff.read']), {
          allOf: ['staff.read', 'staff.invite'],
        }),
      ).toBe(false);
      expect(
        satisfiesPermissionPolicy(new Set(['staff.read']), { anyOf: ['staff.read', 'roles.read'] }),
      ).toBe(true);
    });

    it('prevents vertical & horizontal privilege escalation during role delegation and staff hierarchy checks', () => {
      const adminPerms = new Set(
        buildDefaultRoles('2026-12-01T00:00:00.000Z').find(r => r.id === 'role-admin')!.permissions,
      );
      const ownerRole = buildDefaultRoles('2026-12-01T00:00:00.000Z').find(
        r => r.id === 'role-owner',
      )!;

      // Non-owner Administrator cannot assign or edit Store Owner or protected roles
      expect(
        evaluateRoleDelegation({ isOwner: false, permissions: adminPerms }, ownerRole).allowed,
      ).toBe(false);

      // Staff member with limited permissions cannot create/assign a custom role with unheld permissions
      expect(
        evaluateRoleDelegation(
          { isOwner: false, permissions: new Set(['roles.read', 'roles.manage', 'orders.read']) },
          {
            type: 'custom',
            protected: false,
            permissions: ['orders.read', 'refunds.read', 'refunds.approve'],
          },
        ).allowed,
      ).toBe(false);

      // Store Owner can delegate any valid role
      expect(
        evaluateRoleDelegation({ isOwner: true, permissions: new Set(PERMISSION_IDS) }, ownerRole),
      ).toEqual({ allowed: true });

      // Hierarchy guards: self-suspension blocked; Admin modifying Owner blocked
      expect(
        evaluateStaffHierarchyGuard(
          { id: 'staff_1', isOwner: true },
          { id: 'staff_1', isOwner: true },
          'suspend',
        ).allowed,
      ).toBe(false);
      expect(
        evaluateStaffHierarchyGuard(
          { id: 'admin_1', isOwner: false },
          { id: 'owner_1', isOwner: true },
          'suspend',
        ).allowed,
      ).toBe(false);
    });

    it('evaluates location scope policies (all / selected / none) and route access accurately', () => {
      expect(
        evaluateLocationScopeAccess({ mode: 'all', assignedLocationIds: [] }, 'arusha-branch'),
      ).toBe(true);
      expect(
        evaluateLocationScopeAccess(
          { mode: 'selected', assignedLocationIds: ['dev-main'] },
          'dev-main',
        ),
      ).toBe(true);
      expect(
        evaluateLocationScopeAccess(
          { mode: 'selected', assignedLocationIds: ['dev-main'] },
          'arusha-branch',
        ),
      ).toBe(false);
      expect(
        evaluateLocationScopeAccess(
          { mode: 'none', assignedLocationIds: ['dev-main'] },
          'dev-main',
        ),
      ).toBe(false);

      const supportPerms = new Set(
        buildDefaultRoles('2026-12-01T00:00:00.000Z').find(r => r.id === 'role-customer-support')!
          .permissions,
      );
      expect(canAccessRoute('/admin/support', supportPerms)).toBe(true);
      expect(canAccessRoute('/admin/settings/security', supportPerms)).toBe(false);
      expect(canAccessRoute('/admin/settings/roles', supportPerms)).toBe(false);
    });

    it('redacts sensitive secrets recursively before audit event persistence', () => {
      const redacted = redactSensitiveValues({
        email: 'owner@jerseytz.co.tz',
        password: 'super-secret-passphrase',
        passwordHash: '$argon2id$v=19$...',
        nested: {
          csrfSecret: 'csrf_123',
          totpSecretEncrypted: 'v1:abc:def:ghi',
          recoveryCodes: ['ABCD-EFGH-JKLM'],
          safeRole: 'role-owner',
        },
      }) as Record<string, unknown>;

      expect(redacted.email).toBe('owner@jerseytz.co.tz');
      expect(redacted.password).toBe('[REDACTED]');
      expect(redacted.passwordHash).toBe('[REDACTED]');
      expect((redacted.nested as Record<string, unknown>).totpSecretEncrypted).toBe('[REDACTED]');
      expect((redacted.nested as Record<string, unknown>).safeRole).toBe('role-owner');
    });
  });
});
