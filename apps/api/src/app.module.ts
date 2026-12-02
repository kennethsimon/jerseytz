import {
  type DynamicModule,
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { ConfigModule, registerAs } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter.js';
import { ApiThrottlerGuard } from './common/guards/api-throttler.guard.js';
import { RequestCorrelationMiddleware } from './common/middleware/request-correlation.middleware.js';
import {
  APP_CONFIG_KEY,
  DATABASE_CONFIG_KEY,
  REDIS_CONFIG_KEY,
  SECURITY_CONFIG_KEY,
  STORAGE_CONFIG_KEY,
  resolveStorageConfig,
  appendPoolParameters,
  parseRedisConnectionOptions,
  redactConnectionUri,
  securityConfig,
  validateApiEnvironment,
  type AppRuntimeConfig,
  type DatabaseRuntimeConfig,
  type RedisRuntimeConfig,
  type SecurityRuntimeConfig,
} from './config/index.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { LoggingModule } from './infrastructure/logging/logging.module.js';
import { RequestTimingInterceptor } from './infrastructure/observability/request-metrics.interceptor.js';
import { QueuesModule } from './infrastructure/queues/queues.module.js';
import { RedisThrottlerStorage } from './infrastructure/redis/redis-throttler.storage.js';
import { RedisModule } from './infrastructure/redis/redis.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { CatalogueModule } from './modules/catalogue/catalogue.module.js';
import { CommerceModule } from './modules/commerce/commerce.module.js';
import { CustomerAuthModule } from './modules/customer-auth/customer-auth.module.js';
import { CustomerIdentityModule } from './modules/customer-identity/customer-identity.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { PermissionsModule } from './modules/permissions/permissions.module.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { SecurityAuditModule } from './modules/security-audit/security-audit.module.js';
import { SessionsModule } from './modules/sessions/sessions.module.js';
import { StaffAuthModule } from './modules/staff-auth/staff-auth.module.js';
import { StaffIdentityModule } from './modules/staff-identity/staff-identity.module.js';
import { SystemModule } from './modules/system/system.module.js';
import { VerificationModule } from './modules/verification/verification.module.js';

export interface AppModuleOptions {
  env?: Record<string, unknown>;
  enableVerificationWorker?: boolean;
}

@Module({})
export class AppModule implements NestModule {
  static create(options: AppModuleOptions = {}): DynamicModule {
    const rawSource = options.env ?? process.env;
    const validated = validateApiEnvironment(rawSource);

    const appCfg: AppRuntimeConfig = {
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

    const pooledDbUrl = appendPoolParameters(
      validated.databaseUrl,
      validated.databasePoolMax,
      validated.databaseConnectTimeoutSeconds,
    );
    const dbCfg: DatabaseRuntimeConfig = {
      url: pooledDbUrl,
      redactedUrl: redactConnectionUri(pooledDbUrl),
      poolMax: validated.databasePoolMax,
      connectTimeoutSeconds: validated.databaseConnectTimeoutSeconds,
    };

    const rdCfg: RedisRuntimeConfig = parseRedisConnectionOptions(
      validated.redisUrl,
      validated.redisKeyPrefix,
      validated.redisConnectTimeoutMs,
    );

    const secCfg: SecurityRuntimeConfig = {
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

    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: Boolean(options.env),
          envFilePath: ['.env.local', '.env'],
          load: [
            registerAs(APP_CONFIG_KEY, () => appCfg),
            registerAs(DATABASE_CONFIG_KEY, () => dbCfg),
            registerAs(REDIS_CONFIG_KEY, () => rdCfg),
            registerAs(SECURITY_CONFIG_KEY, () => secCfg),
            registerAs(STORAGE_CONFIG_KEY, () => resolveStorageConfig(validated)),
          ],
        }),
        LoggingModule,
        DatabaseModule,
        RedisModule,
        QueuesModule.register({
          enableVerificationWorker: options.enableVerificationWorker,
        }),
        ThrottlerModule.forRootAsync({
          inject: [securityConfig.KEY, RedisThrottlerStorage],
          useFactory: (sec: SecurityRuntimeConfig, storage: RedisThrottlerStorage) => ({
            storage,
            throttlers: [
              {
                name: 'default',
                ttl: sec.rateLimitWindowMs,
                limit: sec.rateLimitMaxRequests,
              },
            ],
          }),
        }),
        HealthModule,
        SystemModule,
        SecurityAuditModule,
        SessionsModule,
        VerificationModule,
        PermissionsModule,
        RolesModule,
        CustomerAuthModule,
        CustomerIdentityModule,
        StaffAuthModule,
        StaffIdentityModule,
        CatalogueModule,
        InventoryModule,
        CommerceModule,
      ],
      providers: [
        {
          provide: APP_FILTER,
          useClass: GlobalExceptionFilter,
        },
        {
          provide: APP_GUARD,
          useClass: ApiThrottlerGuard,
        },
        {
          provide: APP_INTERCEPTOR,
          useClass: RequestTimingInterceptor,
        },
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestCorrelationMiddleware).forRoutes('*');
  }
}
