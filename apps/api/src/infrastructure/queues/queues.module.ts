import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Module } from '@nestjs/common';
import { redisConfig, type RedisRuntimeConfig } from '../../config/redis.config.js';
import { DEFAULT_BULLMQ_JOB_OPTIONS, QUEUE_NAMES } from './queue.constants.js';
import { SystemVerificationProcessor } from './system-verification.processor.js';

@Module({})
export class QueuesModule {
  static register(options?: { enableVerificationWorker?: boolean }): DynamicModule {
    const enableWorker =
      options?.enableVerificationWorker ?? process.env.JERSEYTZ_ENABLE_VERIFICATION_QUEUE === '1';

    const skipConnect = process.env.JERSEYTZ_SKIP_INFRA_CONNECT === '1';
    if (skipConnect) {
      return {
        module: QueuesModule,
        imports: [],
        providers: [],
        exports: [],
      };
    }

    return {
      module: QueuesModule,
      imports: [
        BullModule.forRootAsync({
          inject: [redisConfig.KEY],
          useFactory: (cfg: RedisRuntimeConfig) => ({
            prefix: cfg.keyPrefix.replace(/:$/, ''),
            connection: {
              host: cfg.host,
              port: cfg.port,
              username: cfg.username,
              password: cfg.password,
              db: cfg.db,
              ...(cfg.tls ? { tls: {} } : {}),
              connectTimeout: cfg.connectTimeoutMs,
              maxRetriesPerRequest: null,
              lazyConnect: true,
              retryStrategy: (times: number) => {
                if (times > 5) return null;
                return Math.min(times * 200, 2000);
              },
            },
            defaultJobOptions: DEFAULT_BULLMQ_JOB_OPTIONS,
          }),
        }),
        ...(enableWorker
          ? [BullModule.registerQueue({ name: QUEUE_NAMES.SYSTEM_VERIFICATION })]
          : []),
      ],
      providers: enableWorker ? [SystemVerificationProcessor] : [],
      exports: enableWorker ? [BullModule] : [],
    };
  }
}
