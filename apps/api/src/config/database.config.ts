import { registerAs } from '@nestjs/config';
import { redactConnectionUri, type ValidatedApiEnv } from './env.schema.js';

export const DATABASE_CONFIG_KEY = 'database';

export interface DatabaseRuntimeConfig {
  url: string;
  redactedUrl: string;
  poolMax: number;
  connectTimeoutSeconds: number;
}

export function appendPoolParameters(
  rawUrl: string,
  poolMax: number,
  connectTimeoutSeconds: number,
): string {
  const parsed = new URL(rawUrl);
  if (!parsed.searchParams.has('connection_limit')) {
    parsed.searchParams.set('connection_limit', String(poolMax));
  }
  if (!parsed.searchParams.has('connect_timeout')) {
    parsed.searchParams.set('connect_timeout', String(connectTimeoutSeconds));
  }
  return parsed.toString();
}

export const databaseConfig = registerAs(DATABASE_CONFIG_KEY, (): DatabaseRuntimeConfig => {
  const validated = (globalThis as { __JERSEYTZ_VALIDATED_ENV__?: ValidatedApiEnv })
    .__JERSEYTZ_VALIDATED_ENV__;
  if (!validated) {
    throw new Error('Database configuration accessed before environment validation.');
  }
  const url = appendPoolParameters(
    validated.databaseUrl,
    validated.databasePoolMax,
    validated.databaseConnectTimeoutSeconds,
  );
  return {
    url,
    redactedUrl: redactConnectionUri(url),
    poolMax: validated.databasePoolMax,
    connectTimeoutSeconds: validated.databaseConnectTimeoutSeconds,
  };
});
