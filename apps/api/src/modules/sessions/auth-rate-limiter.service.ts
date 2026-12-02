import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import { IdentityCryptoService } from './crypto.service.js';

export interface RateLimitRule {
  scope: string;
  limit: number;
  windowSeconds: number;
}

export const AUTH_RATE_RULES = {
  customerRegisterIp: { scope: 'auth:cust:reg:ip', limit: 10, windowSeconds: 60 },
  customerLoginIp: { scope: 'auth:cust:login:ip', limit: 15, windowSeconds: 60 },
  customerLoginIdentifier: { scope: 'auth:cust:login:id', limit: 5, windowSeconds: 300 },
  customerVerifyIp: { scope: 'auth:cust:verify:ip', limit: 10, windowSeconds: 60 },
  customerRecoveryIp: { scope: 'auth:cust:rec:ip', limit: 6, windowSeconds: 300 },
  customerRecoveryIdentifier: { scope: 'auth:cust:rec:id', limit: 3, windowSeconds: 300 },
  staffLoginIp: { scope: 'auth:staff:login:ip', limit: 10, windowSeconds: 60 },
  staffLoginIdentifier: { scope: 'auth:staff:login:id', limit: 5, windowSeconds: 300 },
  staffMfaChallenge: { scope: 'auth:staff:mfa', limit: 6, windowSeconds: 300 },
  staffInvitationAccept: { scope: 'auth:staff:invite', limit: 6, windowSeconds: 300 },
} as const satisfies Record<string, RateLimitRule>;

interface LocalBucket {
  count: number;
  expiresAtMs: number;
}

@Injectable()
export class AuthRateLimiterService {
  private readonly fallbackBuckets = new Map<string, LocalBucket>();

  constructor(
    @Inject(RedisService) private readonly redisService: RedisService,
    @Inject(IdentityCryptoService) private readonly crypto: IdentityCryptoService,
  ) {}

  extractClientIp(req: Request): string {
    return (req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
  }

  async consumeOrThrow(rule: RateLimitRule, rawKeyMaterial: string): Promise<void> {
    const keyHash = this.crypto.sha256Hex(rawKeyMaterial.toLowerCase().trim()).slice(0, 32);
    const bucketKey = `rl:${rule.scope}:${keyHash}`;
    const ttlMs = rule.windowSeconds * 1000;

    let count = 0;
    let remainingMs = ttlMs;

    try {
      const result = await this.redisService.incrementRateLimitWindow(
        `${rule.scope}:${keyHash}`,
        ttlMs,
      );
      count = result.totalHits;
      remainingMs = Math.max(1000, result.timeToExpireMs);
    } catch {
      // Fail-closed local memory fallback so authentication rate limits NEVER turn off if Redis degrades
      const now = Date.now();
      this.pruneExpiredFallback(now);
      const existing = this.fallbackBuckets.get(bucketKey);
      if (!existing || existing.expiresAtMs <= now) {
        this.fallbackBuckets.set(bucketKey, { count: 1, expiresAtMs: now + ttlMs });
        count = 1;
        remainingMs = ttlMs;
      } else {
        existing.count += 1;
        count = existing.count;
        remainingMs = Math.max(1000, existing.expiresAtMs - now);
      }
    }

    if (count > rule.limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
      const retryAt = new Date(Date.now() + retryAfterSeconds * 1000).toISOString();
      throw new ApplicationException({
        status: HttpStatus.TOO_MANY_REQUESTS,
        code: 'RATE_LIMIT_EXCEEDED',
        message: `Too many authentication attempts. Try again in ${retryAfterSeconds} seconds.`,
        details: [{ field: 'retryAt', message: retryAt }],
      });
    }
  }

  private pruneExpiredFallback(nowMs: number): void {
    if (this.fallbackBuckets.size < 500) return;
    for (const [k, v] of this.fallbackBuckets.entries()) {
      if (v.expiresAtMs <= nowMs) {
        this.fallbackBuckets.delete(k);
      }
    }
  }
}
