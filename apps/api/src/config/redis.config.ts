import { registerAs } from '@nestjs/config';
import { redactConnectionUri, type ValidatedApiEnv } from './env.schema.js';

export const REDIS_CONFIG_KEY = 'redis';

export interface RedisRuntimeConfig {
  url: string;
  redactedUrl: string;
  host: string;
  port: number;
  username?: string;
  password?: string;
  db: number;
  tls: boolean;
  keyPrefix: string;
  connectTimeoutMs: number;
}

export function parseRedisConnectionOptions(
  rawUrl: string,
  keyPrefix: string,
  connectTimeoutMs: number,
): RedisRuntimeConfig {
  const parsed = new URL(rawUrl);
  const dbSegment = parsed.pathname.replace(/^\//, '');
  const db = dbSegment ? Number(dbSegment) : 0;
  return {
    url: rawUrl,
    redactedUrl: redactConnectionUri(rawUrl),
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: Number.isInteger(db) && db >= 0 ? db : 0,
    tls: parsed.protocol === 'rediss:',
    keyPrefix,
    connectTimeoutMs,
  };
}

export const redisConfig = registerAs(REDIS_CONFIG_KEY, (): RedisRuntimeConfig => {
  const validated = (globalThis as { __JERSEYTZ_VALIDATED_ENV__?: ValidatedApiEnv })
    .__JERSEYTZ_VALIDATED_ENV__;
  if (!validated) {
    throw new Error('Redis configuration accessed before environment validation.');
  }
  return parseRedisConnectionOptions(
    validated.redisUrl,
    validated.redisKeyPrefix,
    validated.redisConnectTimeoutMs,
  );
});
