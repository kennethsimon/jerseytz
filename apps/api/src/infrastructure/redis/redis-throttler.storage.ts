import { Inject, Injectable } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { RedisService } from './redis.service.js';

interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

interface LocalFallbackWindow {
  hits: number;
  expiresAt: number;
  blockedUntil: number;
}

/**
 * Redis-backed distributed ThrottlerStorage with bounded local in-memory fallback
 * if Redis is momentarily unavailable, preventing Redis blips from causing 500s
 * while maintaining per-instance abuse protection during failover.
 */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly fallback = new Map<string, LocalFallbackWindow>();

  constructor(@Inject(RedisService) private readonly redisService: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const compositeKey = `${throttlerName}:${key}`;
    try {
      const { totalHits, timeToExpireMs } = await this.redisService.incrementRateLimitWindow(
        compositeKey,
        ttl,
      );
      const isBlocked = totalHits > limit;
      const effectiveBlockMs = isBlocked && blockDuration > 0 ? blockDuration : timeToExpireMs;
      return {
        totalHits,
        timeToExpire: Math.ceil(timeToExpireMs / 1000),
        isBlocked,
        timeToBlockExpire: isBlocked ? Math.ceil(effectiveBlockMs / 1000) : 0,
      };
    } catch {
      return this.incrementFallback(compositeKey, ttl, limit, blockDuration);
    }
  }

  private incrementFallback(
    key: string,
    ttlMs: number,
    limit: number,
    blockDurationMs: number,
  ): ThrottlerStorageRecord {
    const now = Date.now();
    if (this.fallback.size > 5000) {
      for (const [k, v] of this.fallback.entries()) {
        if (v.expiresAt <= now && v.blockedUntil <= now) {
          this.fallback.delete(k);
        }
      }
    }

    const existing = this.fallback.get(key);
    if (!existing || existing.expiresAt <= now) {
      const record: LocalFallbackWindow = {
        hits: 1,
        expiresAt: now + ttlMs,
        blockedUntil: 0,
      };
      this.fallback.set(key, record);
      return {
        totalHits: 1,
        timeToExpire: Math.ceil(ttlMs / 1000),
        isBlocked: 1 > limit,
        timeToBlockExpire: 0,
      };
    }

    existing.hits += 1;
    const isBlocked = existing.hits > limit;
    if (isBlocked && blockDurationMs > 0 && existing.blockedUntil <= now) {
      existing.blockedUntil = now + blockDurationMs;
    }

    return {
      totalHits: existing.hits,
      timeToExpire: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
      isBlocked,
      timeToBlockExpire:
        isBlocked && existing.blockedUntil > now
          ? Math.ceil((existing.blockedUntil - now) / 1000)
          : 0,
    };
  }
}
