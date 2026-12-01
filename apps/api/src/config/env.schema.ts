import { z } from 'zod';
import { assertProductionSafetyInvariants, resolveRuntimeEnvironment } from '@jerseytz/config';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export function redactConnectionUri(uri: string | undefined): string {
  if (!uri) return '[unset]';
  try {
    const parsed = new URL(uri);
    if (parsed.password) parsed.password = '***REDACTED***';
    if (parsed.username) parsed.username = '***';
    return parsed.toString();
  } catch {
    return '[invalid-connection-uri]';
  }
}

function parseBooleanFlag(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  throw new Error(`Expected boolean ("true"/"false"/"1"/"0"), received "${raw}".`);
}

function parseTrustProxy(raw: string | undefined): boolean | number {
  if (raw === undefined || raw.trim() === '') return false;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  const hops = Number(trimmed);
  if (Number.isInteger(hops) && hops >= 0 && hops <= 10) {
    return hops === 0 ? false : hops;
  }
  throw new Error(
    `TRUST_PROXY must be "true", "false", or an integer hop count (0-10); received "${raw}".`,
  );
}

function validateHttpOrigin(value: string, label: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new Error(`${label} contains malformed URL "${value}".`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${label} must use http:// or https:// protocol ("${value}").`);
  }
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error(`${label} must be a bare origin without path, query, or hash ("${value}").`);
  }
  return parsed.origin;
}

function validatePostgresUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URI.');
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('DATABASE_URL must start with postgresql:// or postgres://.');
  }
  if (!parsed.hostname || !parsed.pathname || parsed.pathname === '/') {
    throw new Error('DATABASE_URL must specify a host and database name.');
  }
  return value.trim();
}

function validateRedisUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new Error('REDIS_URL must be a valid Redis connection URI.');
  }
  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    throw new Error('REDIS_URL must start with redis:// or rediss://.');
  }
  if (!parsed.hostname) {
    throw new Error('REDIS_URL must specify a hostname.');
  }
  return value.trim();
}

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  JERSEYTZ_ENV: z.enum(['development', 'test', 'staging', 'production']).optional(),
  API_HOST: z.string().trim().min(1).default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3002),
  API_PREFIX: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/i, 'API_PREFIX must contain only alphanumeric characters or hyphens.')
    .default('api'),
  API_VERSION: z
    .string()
    .trim()
    .regex(/^[0-9]+$/, 'API_VERSION must be a numeric major version such as "1".')
    .default('1'),
  DATABASE_URL: z.string().trim().min(1, 'DATABASE_URL is required.'),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_CONNECT_TIMEOUT_SECONDS: z.coerce.number().int().min(1).max(60).default(5),
  REDIS_URL: z.string().trim().min(1, 'REDIS_URL is required.'),
  REDIS_KEY_PREFIX: z
    .string()
    .trim()
    .regex(/^[a-z0-9:_-]+$/i, 'REDIS_KEY_PREFIX contains invalid characters.')
    .optional(),
  REDIS_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(250).max(30000).default(5000),
  STOREFRONT_URL: z.string().trim().default('http://127.0.0.1:3000'),
  ADMIN_URL: z.string().trim().default('http://127.0.0.1:3001'),
  CORS_ALLOWED_ORIGINS: z.string().trim().optional(),
  LOG_LEVEL: z.enum(LOG_LEVELS).optional(),
  SWAGGER_ENABLED: z.string().optional(),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3_600_000).default(60_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).max(10_000).default(100),
  BODY_LIMIT_BYTES: z.coerce.number().int().min(1024).max(10_485_760).default(1_048_576),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
  TRUST_PROXY: z.string().optional(),
  APP_TIMEZONE: z.literal('Africa/Dar_es_Salaam').default('Africa/Dar_es_Salaam'),
  DEFAULT_CURRENCY: z.literal('TZS').default('TZS'),
});

export interface ValidatedApiEnv {
  nodeEnv: 'development' | 'test' | 'production';
  stage: 'development' | 'test' | 'staging' | 'production';
  apiHost: string;
  apiPort: number;
  apiPrefix: string;
  apiVersion: string;
  databaseUrl: string;
  databasePoolMax: number;
  databaseConnectTimeoutSeconds: number;
  redisUrl: string;
  redisKeyPrefix: string;
  redisConnectTimeoutMs: number;
  storefrontUrl: string;
  adminUrl: string;
  corsAllowedOrigins: string[];
  logLevel: LogLevel;
  swaggerEnabled: boolean;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  bodyLimitBytes: number;
  shutdownTimeoutMs: number;
  trustProxy: boolean | number;
  appTimezone: 'Africa/Dar_es_Salaam';
  defaultCurrency: 'TZS';
}

export function validateApiEnvironment(rawEnv: Record<string, unknown>): ValidatedApiEnv {
  const stringEnv = rawEnv as NodeJS.ProcessEnv;

  // Enforce workspace-wide staging/production safety invariants (rejects JERSEYTZ_ADMIN_PREVIEW=1 & JERSEYTZ_SIMULATE_PAYMENTS=true)
  assertProductionSafetyInvariants(stringEnv);

  const parsed = rawEnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map(issue => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid @jerseytz/api environment configuration: ${issues}`);
  }

  const data = parsed.data;
  const stage = resolveRuntimeEnvironment({
    NODE_ENV: data.NODE_ENV,
    JERSEYTZ_ENV: data.JERSEYTZ_ENV,
  });

  const databaseUrl = validatePostgresUrl(data.DATABASE_URL);
  const redisUrl = validateRedisUrl(data.REDIS_URL);
  const storefrontUrl = validateHttpOrigin(data.STOREFRONT_URL, 'STOREFRONT_URL');
  const adminUrl = validateHttpOrigin(data.ADMIN_URL, 'ADMIN_URL');

  const rawOrigins = data.CORS_ALLOWED_ORIGINS
    ? data.CORS_ALLOWED_ORIGINS.split(',')
        .map(s => s.trim())
        .filter(Boolean)
    : [storefrontUrl, adminUrl];

  if (rawOrigins.includes('*')) {
    throw new Error(
      'CORS_ALLOWED_ORIGINS must not contain wildcard "*" when credentialed session policies are supported.',
    );
  }
  const corsAllowedOrigins = [
    ...new Set(rawOrigins.map(o => validateHttpOrigin(o, 'CORS_ALLOWED_ORIGINS'))),
  ];

  if (stage === 'production' || stage === 'staging') {
    if (databaseUrl.includes('jerseytz_dev_only')) {
      throw new Error(
        `Default local development database credentials are forbidden when stage="${stage}".`,
      );
    }
  }

  const defaultSwagger = stage === 'development' || stage === 'test';
  const swaggerEnabled = parseBooleanFlag(data.SWAGGER_ENABLED, defaultSwagger);
  const trustProxy = parseTrustProxy(data.TRUST_PROXY);
  const defaultLogLevel: LogLevel =
    stage === 'test' ? 'silent' : stage === 'development' ? 'debug' : 'info';
  const defaultPrefix = `jtz:${stage === 'production' ? 'prod' : stage === 'development' ? 'dev' : stage}:`;

  return {
    nodeEnv: data.NODE_ENV,
    stage,
    apiHost: data.API_HOST,
    apiPort: data.API_PORT,
    apiPrefix: data.API_PREFIX,
    apiVersion: data.API_VERSION,
    databaseUrl,
    databasePoolMax: data.DATABASE_POOL_MAX,
    databaseConnectTimeoutSeconds: data.DATABASE_CONNECT_TIMEOUT_SECONDS,
    redisUrl,
    redisKeyPrefix: data.REDIS_KEY_PREFIX ?? defaultPrefix,
    redisConnectTimeoutMs: data.REDIS_CONNECT_TIMEOUT_MS,
    storefrontUrl,
    adminUrl,
    corsAllowedOrigins,
    logLevel: data.LOG_LEVEL ?? defaultLogLevel,
    swaggerEnabled,
    rateLimitWindowMs: data.RATE_LIMIT_WINDOW_MS,
    rateLimitMaxRequests: data.RATE_LIMIT_MAX_REQUESTS,
    bodyLimitBytes: data.BODY_LIMIT_BYTES,
    shutdownTimeoutMs: data.SHUTDOWN_TIMEOUT_MS,
    trustProxy,
    appTimezone: data.APP_TIMEZONE,
    defaultCurrency: data.DEFAULT_CURRENCY,
  };
}
