import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { Redis } from 'ioredis';
import { redisConfig, type RedisRuntimeConfig } from '../../config/redis.config.js';

@Injectable()
export class RedisService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  constructor(
    @Inject(redisConfig.KEY)
    private readonly cfg: RedisRuntimeConfig,
  ) {
    this.client = new Redis({
      host: cfg.host,
      port: cfg.port,
      username: cfg.username,
      password: cfg.password,
      db: cfg.db,
      ...(cfg.tls ? { tls: {} } : {}),
      keyPrefix: cfg.keyPrefix,
      lazyConnect: true,
      connectTimeout: cfg.connectTimeoutMs,
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      retryStrategy: (times: number) => {
        if (times > 5) return null;
        return Math.min(times * 200, 2000);
      },
    });

    this.client.on('error', (err: Error) => {
      // Suppress noisy unhandled error events; readiness checks surface connectivity state cleanly
      this.logger.debug(`Redis client event: ${err.message}`);
    });
  }

  async onModuleInit(): Promise<void> {
    if (process.env.JERSEYTZ_SKIP_INFRA_CONNECT === '1') {
      return;
    }
    try {
      await this.client.connect();
      this.logger.log(
        `Redis client initialized (${this.cfg.redactedUrl}, prefix="${this.cfg.keyPrefix}")`,
      );
    } catch (error) {
      this.logger.warn(
        `Redis initial connection deferred (${this.cfg.redactedUrl}): ${
          error instanceof Error ? error.message : 'unreachable'
        }`,
      );
    }
  }

  async ping(timeoutMs = 2000): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      if (this.client.status === 'wait' || this.client.status === 'end') {
        await this.client.connect();
      }
      const pong = await Promise.race([
        this.client.ping(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Redis ping timed out')), timeoutMs);
        }),
      ]);
      return pong === 'PONG';
    } catch {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  getKeyPrefix(): string {
    return this.cfg.keyPrefix;
  }

  async setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.client.set(key, value, 'EX', ttlSeconds);
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async ttlSeconds(key: string): Promise<number> {
    return this.client.ttl(key);
  }

  async del(...keys: string[]): Promise<number> {
    if (keys.length === 0) return 0;
    return this.client.del(...keys);
  }

  /**
   * Atomically increments a sliding-window counter with millisecond TTL using a single Lua script
   * so distributed API instances share exact rate-limit state without race conditions.
   */
  async incrementRateLimitWindow(
    key: string,
    ttlMs: number,
  ): Promise<{ totalHits: number; timeToExpireMs: number }> {
    const lua = `
      local hits = redis.call("INCR", KEYS[1])
      if hits == 1 then
        redis.call("PEXPIRE", KEYS[1], ARGV[1])
      end
      local pttl = redis.call("PTTL", KEYS[1])
      if pttl < 0 then
        redis.call("PEXPIRE", KEYS[1], ARGV[1])
        pttl = tonumber(ARGV[1])
      end
      return { hits, pttl }
    `;
    const [hits, pttl] = (await this.client.eval(lua, 1, `rl:${key}`, String(ttlMs))) as [
      number,
      number,
    ];
    return { totalHits: Number(hits), timeToExpireMs: Math.max(0, Number(pttl)) };
  }

  getRawClient(): Redis {
    return this.client;
  }

  async onApplicationShutdown(signal?: string): Promise<void> {
    try {
      if (this.client.status === 'ready' || this.client.status === 'connect') {
        await this.client.quit();
      } else {
        this.client.disconnect();
      }
      this.logger.log(`Redis client disconnected cleanly (signal=${signal ?? 'manual'})`);
    } catch {
      this.client.disconnect();
    }
  }
}
