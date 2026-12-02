import { z } from 'zod';
import { assertProductionSafetyInvariants, resolveRuntimeEnvironment } from '@jerseytz/config';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export const DEV_ONLY_MFA_KEY_HEX =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
export const DEV_ONLY_CHALLENGE_SECRET =
  'jerseytz-dev-only-challenge-hmac-secret-do-not-use-in-prod';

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

function parseMfaEncryptionKeyHex(raw: string | undefined, stage: string): string {
  const candidate =
    raw?.trim() || (stage === 'development' || stage === 'test' ? DEV_ONLY_MFA_KEY_HEX : '');
  if (!candidate) {
    throw new Error(
      `MFA_ENCRYPTION_KEY is required when stage="${stage}" (64-char hex or 32-byte base64).`,
    );
  }
  if ((stage === 'production' || stage === 'staging') && candidate === DEV_ONLY_MFA_KEY_HEX) {
    throw new Error(`Default development MFA_ENCRYPTION_KEY is forbidden when stage="${stage}".`);
  }
  if (/^[0-9a-fA-F]{64}$/.test(candidate)) {
    return candidate.toLowerCase();
  }
  const decoded = Buffer.from(candidate, 'base64');
  if (decoded.byteLength === 32) {
    return decoded.toString('hex');
  }
  throw new Error(
    'MFA_ENCRYPTION_KEY must be a 32-byte key encoded as 64 hex characters or base64.',
  );
}

function parseChallengeSecret(raw: string | undefined, stage: string): string {
  const candidate =
    raw?.trim() || (stage === 'development' || stage === 'test' ? DEV_ONLY_CHALLENGE_SECRET : '');
  if (!candidate || candidate.length < 32) {
    throw new Error(`CHALLENGE_HMAC_SECRET must be at least 32 characters when stage="${stage}".`);
  }
  if ((stage === 'production' || stage === 'staging') && candidate === DEV_ONLY_CHALLENGE_SECRET) {
    throw new Error(
      `Default development CHALLENGE_HMAC_SECRET is forbidden when stage="${stage}".`,
    );
  }
  return candidate;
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
  MFA_ENCRYPTION_KEY: z.string().optional(),
  CHALLENGE_HMAC_SECRET: z.string().optional(),
  CUSTOMER_SESSION_IDLE_MINUTES: z.coerce.number().int().min(15).max(43_200).default(10_080),
  CUSTOMER_SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).max(2_160).default(720),
  STAFF_SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(480).default(60),
  STAFF_SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  STAFF_MFA_POLICY: z.enum(['all-staff', 'owners-and-admins', 'optional']).default('all-staff'),
  SMTP_HOST: z.string().trim().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_SECURE: z.string().optional(),
  SMTP_USER: z.string().trim().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().trim().default('JerseyTZ Security <no-reply@jerseytz.local>'),
  SMS_PROVIDER_MODE: z.enum(['unconfigured', 'dev_sandbox']).optional(),
  ENABLE_DEV_AUTH_SANDBOX: z.string().optional(),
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
  mfaEncryptionKeyHex: string;
  challengeHmacSecret: string;
  customerSessionIdleMinutes: number;
  customerSessionAbsoluteHours: number;
  staffSessionIdleMinutes: number;
  staffSessionAbsoluteHours: number;
  staffMfaPolicy: 'all-staff' | 'owners-and-admins' | 'optional';
  smtpHost?: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser?: string;
  smtpPass?: string;
  smtpFrom: string;
  smsProviderMode: 'unconfigured' | 'dev_sandbox';
  enableDevAuthSandbox: boolean;
  appTimezone: 'Africa/Dar_es_Salaam';
  defaultCurrency: 'TZS';
}

export function validateApiEnvironment(rawEnv: Record<string, unknown>): ValidatedApiEnv {
  const stringEnv = rawEnv as NodeJS.ProcessEnv;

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

  const isProdLike = stage === 'production' || stage === 'staging';
  if (isProdLike && databaseUrl.includes('jerseytz_dev_only')) {
    throw new Error(
      `Default local development database credentials are forbidden when stage="${stage}".`,
    );
  }

  const mfaEncryptionKeyHex = parseMfaEncryptionKeyHex(data.MFA_ENCRYPTION_KEY, stage);
  const challengeHmacSecret = parseChallengeSecret(data.CHALLENGE_HMAC_SECRET, stage);

  const smsProviderMode = data.SMS_PROVIDER_MODE ?? (isProdLike ? 'unconfigured' : 'dev_sandbox');
  if (isProdLike && smsProviderMode === 'dev_sandbox') {
    throw new Error(`SMS_PROVIDER_MODE="dev_sandbox" is forbidden when stage="${stage}".`);
  }

  const enableDevAuthSandbox = parseBooleanFlag(
    data.ENABLE_DEV_AUTH_SANDBOX,
    stage === 'development' || stage === 'test',
  );
  if (isProdLike && enableDevAuthSandbox) {
    throw new Error(`ENABLE_DEV_AUTH_SANDBOX cannot be enabled when stage="${stage}".`);
  }

  const defaultSwagger = stage === 'development' || stage === 'test';
  const swaggerEnabled = parseBooleanFlag(data.SWAGGER_ENABLED, defaultSwagger);
  const trustProxy = parseTrustProxy(data.TRUST_PROXY);
  const smtpSecure = parseBooleanFlag(data.SMTP_SECURE, false);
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
    mfaEncryptionKeyHex,
    challengeHmacSecret,
    customerSessionIdleMinutes: data.CUSTOMER_SESSION_IDLE_MINUTES,
    customerSessionAbsoluteHours: data.CUSTOMER_SESSION_ABSOLUTE_HOURS,
    staffSessionIdleMinutes: data.STAFF_SESSION_IDLE_MINUTES,
    staffSessionAbsoluteHours: data.STAFF_SESSION_ABSOLUTE_HOURS,
    staffMfaPolicy: data.STAFF_MFA_POLICY,
    smtpHost: data.SMTP_HOST || undefined,
    smtpPort: data.SMTP_PORT,
    smtpSecure,
    smtpUser: data.SMTP_USER || undefined,
    smtpPass: data.SMTP_PASS || undefined,
    smtpFrom: data.SMTP_FROM,
    smsProviderMode,
    enableDevAuthSandbox,
    appTimezone: data.APP_TIMEZONE,
    defaultCurrency: data.DEFAULT_CURRENCY,
  };
}
