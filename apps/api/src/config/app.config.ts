import { registerAs } from '@nestjs/config';
import type { ValidatedApiEnv } from './env.schema.js';

export const APP_CONFIG_KEY = 'app';

export interface AppRuntimeConfig {
  name: string;
  nodeEnv: ValidatedApiEnv['nodeEnv'];
  stage: ValidatedApiEnv['stage'];
  host: string;
  port: number;
  apiPrefix: string;
  apiVersion: string;
  storefrontUrl: string;
  adminUrl: string;
  logLevel: ValidatedApiEnv['logLevel'];
  swaggerEnabled: boolean;
  shutdownTimeoutMs: number;
  timezone: 'Africa/Dar_es_Salaam';
  currency: 'TZS';
}

export const appConfig = registerAs(APP_CONFIG_KEY, (): AppRuntimeConfig => {
  const validated = (globalThis as { __JERSEYTZ_VALIDATED_ENV__?: ValidatedApiEnv })
    .__JERSEYTZ_VALIDATED_ENV__;
  if (!validated) {
    throw new Error('Application configuration accessed before environment validation.');
  }
  return {
    name: 'JerseyTZ API',
    nodeEnv: validated.nodeEnv,
    stage: validated.stage,
    host: validated.apiHost,
    port: validated.apiPort,
    apiPrefix: validated.apiPrefix,
    apiVersion: validated.apiVersion,
    storefrontUrl: validated.storefrontUrl,
    adminUrl: validated.adminUrl,
    logLevel: validated.logLevel,
    swaggerEnabled: validated.swaggerEnabled,
    shutdownTimeoutMs: validated.shutdownTimeoutMs,
    timezone: validated.appTimezone,
    currency: validated.defaultCurrency,
  };
});
