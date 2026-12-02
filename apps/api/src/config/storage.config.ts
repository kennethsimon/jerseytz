import { registerAs } from '@nestjs/config';
import {
  validateApiEnvironment,
  type StorageProviderKind,
  type ValidatedApiEnv,
} from './env.schema.js';

export const STORAGE_CONFIG_KEY = 'storage';

export interface StorageRuntimeConfig {
  stage: 'development' | 'test' | 'staging' | 'production';
  provider: StorageProviderKind;
  r2AccountId?: string;
  r2AccessKeyId?: string;
  r2SecretAccessKey?: string;
  r2BucketName?: string;
  r2EndpointUrl?: string;
  r2PublicBaseUrl?: string;
  localMediaStorageDir: string;
  maxImageSizeBytes: number;
  uploadExpirationSeconds: number;
  uploadSigningSecret: string;
  apiPublicBaseUrl: string;
}

export function resolveStorageConfig(validated: ValidatedApiEnv): StorageRuntimeConfig {
  return {
    stage: validated.stage,
    provider: validated.storageProvider,
    r2AccountId: validated.r2AccountId,
    r2AccessKeyId: validated.r2AccessKeyId,
    r2SecretAccessKey: validated.r2SecretAccessKey,
    r2BucketName: validated.r2BucketName,
    r2EndpointUrl: validated.r2EndpointUrl,
    r2PublicBaseUrl: validated.r2PublicBaseUrl,
    localMediaStorageDir: validated.localMediaStorageDir,
    maxImageSizeBytes: validated.mediaMaxImageSizeBytes,
    uploadExpirationSeconds: validated.mediaUploadExpirationSeconds,
    uploadSigningSecret: validated.challengeHmacSecret,
    apiPublicBaseUrl: `http://${validated.apiHost}:${validated.apiPort}/${validated.apiPrefix}/v${validated.apiVersion}`,
  };
}

export const storageConfig = registerAs(STORAGE_CONFIG_KEY, () =>
  resolveStorageConfig(validateApiEnvironment(process.env)),
);
