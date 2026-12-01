import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { PrismaClient, type Prisma } from '@prisma/client';
import { databaseConfig, type DatabaseRuntimeConfig } from '../../config/database.config.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(PrismaService.name);
  private connected = false;

  constructor(
    @Inject(databaseConfig.KEY)
    private readonly dbConfig: DatabaseRuntimeConfig,
  ) {
    super({
      datasources: {
        db: { url: dbConfig.url },
      },
      log: [
        { level: 'warn', emit: 'stdout' },
        { level: 'error', emit: 'stdout' },
      ],
    });
  }

  async onModuleInit(): Promise<void> {
    // Allow OpenAPI offline schema generation without active DB socket when explicitly flagged
    if (process.env.JERSEYTZ_SKIP_INFRA_CONNECT === '1') {
      return;
    }
    try {
      await this.$connect();
      this.connected = true;
      this.logger.log(`PostgreSQL client initialized (${this.dbConfig.redactedUrl})`);
    } catch (error) {
      this.connected = false;
      this.logger.warn(
        `PostgreSQL initial connection deferred (${this.dbConfig.redactedUrl}): ${
          error instanceof Error ? error.message.split('\n')[0] : 'unreachable'
        }`,
      );
    }
  }

  async ping(timeoutMs = 2500): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.$queryRaw`SELECT 1`,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Database ping timed out')), timeoutMs);
        }),
      ]);
      this.connected = true;
      return true;
    } catch {
      this.connected = false;
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Executes an interactive ACID transaction with explicit timeout bounds.
   * Domain modules use this directly rather than hiding SQL locking semantics behind opaque wrappers.
   */
  async executeTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: {
      maxWait?: number;
      timeout?: number;
      isolationLevel?: Prisma.TransactionIsolationLevel;
    },
  ): Promise<T> {
    return this.$transaction(fn, {
      maxWait: options?.maxWait ?? 3_000,
      timeout: options?.timeout ?? 8_000,
      ...(options?.isolationLevel ? { isolationLevel: options.isolationLevel } : {}),
    });
  }

  isConnected(): boolean {
    return this.connected;
  }

  async onApplicationShutdown(signal?: string): Promise<void> {
    try {
      await this.$disconnect();
      this.connected = false;
      this.logger.log(`PostgreSQL client disconnected cleanly (signal=${signal ?? 'manual'})`);
    } catch (error) {
      this.logger.error(
        `Error disconnecting PostgreSQL client: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }
}
