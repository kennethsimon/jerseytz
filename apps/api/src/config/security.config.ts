import { registerAs } from '@nestjs/config';
import type { ValidatedApiEnv } from './env.schema.js';

export const SECURITY_CONFIG_KEY = 'security';

export interface SecurityRuntimeConfig {
  corsAllowedOrigins: string[];
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  bodyLimitBytes: number;
  trustProxy: boolean | number;
}

export const securityConfig = registerAs(SECURITY_CONFIG_KEY, (): SecurityRuntimeConfig => {
  const validated = (globalThis as { __JERSEYTZ_VALIDATED_ENV__?: ValidatedApiEnv })
    .__JERSEYTZ_VALIDATED_ENV__;
  if (!validated) {
    throw new Error('Security configuration accessed before environment validation.');
  }
  return {
    corsAllowedOrigins: validated.corsAllowedOrigins,
    rateLimitWindowMs: validated.rateLimitWindowMs,
    rateLimitMaxRequests: validated.rateLimitMaxRequests,
    bodyLimitBytes: validated.bodyLimitBytes,
    trustProxy: validated.trustProxy,
  };
});
