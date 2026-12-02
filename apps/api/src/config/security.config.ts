import { registerAs } from '@nestjs/config';
import type { ValidatedApiEnv } from './env.schema.js';

export const SECURITY_CONFIG_KEY = 'security';

export interface SecurityRuntimeConfig {
  stage: 'development' | 'test' | 'staging' | 'production';
  storefrontUrl: string;
  adminUrl: string;
  corsAllowedOrigins: string[];
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  bodyLimitBytes: number;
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
}

export const securityConfig = registerAs(SECURITY_CONFIG_KEY, (): SecurityRuntimeConfig => {
  const validated = (globalThis as { __JERSEYTZ_VALIDATED_ENV__?: ValidatedApiEnv })
    .__JERSEYTZ_VALIDATED_ENV__;
  if (!validated) {
    throw new Error('Security configuration accessed before environment validation.');
  }
  return {
    stage: validated.stage,
    storefrontUrl: validated.storefrontUrl,
    adminUrl: validated.adminUrl,
    corsAllowedOrigins: validated.corsAllowedOrigins,
    rateLimitWindowMs: validated.rateLimitWindowMs,
    rateLimitMaxRequests: validated.rateLimitMaxRequests,
    bodyLimitBytes: validated.bodyLimitBytes,
    trustProxy: validated.trustProxy,
    mfaEncryptionKeyHex: validated.mfaEncryptionKeyHex,
    challengeHmacSecret: validated.challengeHmacSecret,
    customerSessionIdleMinutes: validated.customerSessionIdleMinutes,
    customerSessionAbsoluteHours: validated.customerSessionAbsoluteHours,
    staffSessionIdleMinutes: validated.staffSessionIdleMinutes,
    staffSessionAbsoluteHours: validated.staffSessionAbsoluteHours,
    staffMfaPolicy: validated.staffMfaPolicy,
    smtpHost: validated.smtpHost,
    smtpPort: validated.smtpPort,
    smtpSecure: validated.smtpSecure,
    smtpUser: validated.smtpUser,
    smtpPass: validated.smtpPass,
    smtpFrom: validated.smtpFrom,
    smsProviderMode: validated.smsProviderMode,
    enableDevAuthSandbox: validated.enableDevAuthSandbox,
  };
});
