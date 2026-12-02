import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SECURITY_CONFIG_KEY, type SecurityRuntimeConfig } from '../../config/security.config.js';

/**
 * OWASP recommended Argon2id interactive parameters:
 * - algorithm: 2 (Argon2id)
 * - memoryCost: 19456 KiB (19 MiB)
 * - timeCost: 2 iterations
 * - parallelism: 1 lane
 * - outputLen: 32 bytes
 */
export const ARGON2ID_ALGORITHM = 2;
export const ARGON2ID_MEMORY_COST = 19_456;
export const ARGON2ID_TIME_COST = 2;
export const ARGON2ID_PARALLELISM = 1;
export const ARGON2ID_OUTPUT_LEN = 32;

const RECOVERY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

@Injectable()
export class IdentityCryptoService {
  private readonly mfaKey: Buffer;
  private readonly challengeSecret: string;
  private dummyPasswordHashPromise: Promise<string> | null = null;

  constructor(@Inject(ConfigService) private readonly configService: ConfigService) {
    const security = this.configService.getOrThrow<SecurityRuntimeConfig>(SECURITY_CONFIG_KEY);
    this.mfaKey = Buffer.from(security.mfaEncryptionKeyHex, 'hex');
    if (this.mfaKey.byteLength !== 32) {
      throw new Error('MFA encryption key must decode to exactly 32 bytes.');
    }
    this.challengeSecret = security.challengeHmacSecret;
  }

  async hashPassword(password: string): Promise<string> {
    return argon2Hash(password, {
      algorithm: ARGON2ID_ALGORITHM,
      memoryCost: ARGON2ID_MEMORY_COST,
      timeCost: ARGON2ID_TIME_COST,
      parallelism: ARGON2ID_PARALLELISM,
      outputLen: ARGON2ID_OUTPUT_LEN,
    });
  }

  async verifyPassword(hash: string, candidatePassword: string): Promise<boolean> {
    try {
      return await argon2Verify(hash, candidatePassword);
    } catch {
      return false;
    }
  }

  /**
   * Executes a real Argon2id verification against an in-memory dummy hash when an identifier
   * does not exist, equalizing response timing against account enumeration attacks.
   */
  async verifyAgainstDummyPassword(candidatePassword: string): Promise<void> {
    if (!this.dummyPasswordHashPromise) {
      this.dummyPasswordHashPromise = this.hashPassword(
        'jerseytz-dummy-equalization-passphrase-not-valid',
      );
    }
    const dummy = await this.dummyPasswordHashPromise;
    await this.verifyPassword(dummy, candidatePassword);
  }

  needsPasswordRehash(storedHash: string): boolean {
    if (!storedHash.startsWith('$argon2id$')) return true;
    const match = storedHash.match(/m=(\d+),t=(\d+),p=(\d+)/);
    if (!match) return true;
    const mem = Number(match[1]);
    const time = Number(match[2]);
    return mem < ARGON2ID_MEMORY_COST || time < ARGON2ID_TIME_COST;
  }

  generateOpaqueToken(byteLength = 32): { rawToken: string; tokenDigest: string } {
    const rawToken = randomBytes(byteLength).toString('base64url');
    return {
      rawToken,
      tokenDigest: this.sha256Hex(rawToken),
    };
  }

  generateCsrfToken(): string {
    return randomBytes(24).toString('base64url');
  }

  sha256Hex(value: string): string {
    return createHash('sha256').update(value, 'utf8').digest('hex');
  }

  generateNumericOtp(digits = 6): string {
    const max = 10 ** digits;
    return String(randomInt(0, max)).padStart(digits, '0');
  }

  computeOtpHmac(params: {
    purpose: string;
    destination: string;
    customerId: string;
    code: string;
  }): string {
    const normalizedCode = params.code.replace(/[\s-]/g, '');
    return createHmac('sha256', this.challengeSecret)
      .update(
        `${params.purpose}:${params.customerId}:${params.destination.toLowerCase()}:${normalizedCode}`,
        'utf8',
      )
      .digest('hex');
  }

  verifyHexDigestConstantTime(expectedHex: string, actualHex: string): boolean {
    if (expectedHex.length !== actualHex.length || expectedHex.length % 2 !== 0) {
      return false;
    }
    const a = Buffer.from(expectedHex, 'hex');
    const b = Buffer.from(actualHex, 'hex');
    if (a.byteLength !== b.byteLength || a.byteLength === 0) return false;
    return timingSafeEqual(a, b);
  }

  verifyStringConstantTime(expected: string, actual: string): boolean {
    const digestA = this.sha256Hex(expected);
    const digestB = this.sha256Hex(actual);
    return this.verifyHexDigestConstantTime(digestA, digestB);
  }

  /**
   * Encrypts sensitive TOTP secrets at rest using AES-256-GCM with a random 96-bit IV
   * and 128-bit authentication tag (`v1:<iv_b64url>:<tag_b64url>:<ciphertext_b64url>`).
   */
  encryptMfaSecret(plaintextSecret: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.mfaKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintextSecret, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `v1:${iv.toString('base64url')}:${authTag.toString('base64url')}:${encrypted.toString('base64url')}`;
  }

  decryptMfaSecret(serializedCiphertext: string): string {
    const parts = serializedCiphertext.split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') {
      throw new Error('Malformed encrypted MFA secret envelope.');
    }
    const iv = Buffer.from(parts[1]!, 'base64url');
    const authTag = Buffer.from(parts[2]!, 'base64url');
    const ciphertext = Buffer.from(parts[3]!, 'base64url');
    if (iv.byteLength !== 12 || authTag.byteLength !== 16) {
      throw new Error('Invalid MFA cipher parameters.');
    }
    const decipher = createDecipheriv('aes-256-gcm', this.mfaKey, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  }

  generateRecoveryCodes(
    staffId: string,
    count = 10,
  ): Array<{ plainCode: string; codeDigest: string }> {
    const generated: Array<{ plainCode: string; codeDigest: string }> = [];
    const seen = new Set<string>();
    while (generated.length < count) {
      let chars = '';
      for (let i = 0; i < 12; i++) {
        chars += RECOVERY_ALPHABET[randomInt(0, RECOVERY_ALPHABET.length)];
      }
      const formatted = `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
      if (seen.has(formatted)) continue;
      seen.add(formatted);
      generated.push({
        plainCode: formatted,
        codeDigest: this.hashRecoveryCode(staffId, formatted),
      });
    }
    return generated;
  }

  hashRecoveryCode(staffId: string, rawCode: string): string {
    const canonical = rawCode.replace(/[\s-]/g, '').toUpperCase();
    return createHmac('sha256', this.challengeSecret)
      .update(`staff-recovery:${staffId}:${canonical}`, 'utf8')
      .digest('hex');
  }
}
