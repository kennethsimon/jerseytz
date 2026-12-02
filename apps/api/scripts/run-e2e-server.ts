import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { configureNestApplication } from '../src/bootstrap.js';
import {
  startIsolatedTestPostgres,
  type IsolatedPostgresHandle,
} from '../test/helpers/ephemeral-postgres.js';
import {
  startIsolatedTestRedis,
  type IsolatedRedisHandle,
} from '../test/helpers/ephemeral-redis.js';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function main() {
  const port = Number(process.env.PORT || '3105');
  let pgHandle: IsolatedPostgresHandle | null = null;
  let redisHandle: IsolatedRedisHandle | null = null;

  let databaseUrl = process.env.DATABASE_URL?.trim();
  let redisUrl = process.env.REDIS_URL?.trim();
  let redisPrefix = process.env.REDIS_KEY_PREFIX?.trim() || 'jerseytz:e2e';

  if (!databaseUrl) {
    pgHandle = await startIsolatedTestPostgres();
    databaseUrl = pgHandle.databaseUrl;
  } else {
    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: apiRoot,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'inherit',
    });
  }

  if (!redisUrl) {
    redisHandle = await startIsolatedTestRedis();
    redisUrl = redisHandle.redisUrl;
    redisPrefix = redisHandle.keyPrefix;
  }

  // Seed canonical 88 permissions, 12 roles, security policy, and explicit test identities
  execFileSync('npx', ['tsx', 'prisma/seed.ts'], {
    cwd: apiRoot,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      JERSEYTZ_ENV: 'test',
      DATABASE_URL: databaseUrl,
      JERSEYTZ_SEED_DEV_IDENTITIES: '1',
    },
    stdio: 'inherit',
  });

  const allowedOrigins =
    process.env.CORS_ALLOWED_ORIGINS ||
    'http://127.0.0.1:3100,http://127.0.0.1:3101,http://127.0.0.1:3102,http://127.0.0.1:3103';

  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.create({
      env: {
        NODE_ENV: 'development',
        JERSEYTZ_ENV: 'development',
        PORT: String(port),
        DATABASE_URL: databaseUrl,
        REDIS_URL: redisUrl,
        REDIS_KEY_PREFIX: redisPrefix,
        CORS_ALLOWED_ORIGINS: allowedOrigins,
        MFA_ENCRYPTION_KEY:
          process.env.MFA_ENCRYPTION_KEY ||
          '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        AUTH_CHALLENGE_HMAC_SECRET:
          process.env.AUTH_CHALLENGE_HMAC_SECRET ||
          'playwright-e2e-challenge-hmac-secret-2026-jerseytz',
        ENABLE_DEV_AUTH_SANDBOX: 'true',
        RATE_LIMIT_WINDOW_MS: '60000',
        RATE_LIMIT_MAX_REQUESTS: '1000',
        SWAGGER_ENABLED: 'false',
        LOG_LEVEL: 'warn',
      },
    }),
    { bufferLogs: true, bodyParser: false },
  );

  configureNestApplication(app);
  await app.listen(port, '127.0.0.1');
  console.log(`[e2e-api] Listening on http://127.0.0.1:${port}`);

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      await app.close();
    } catch {
      // Ignore
    }
    await Promise.all([
      pgHandle ? pgHandle.cleanup() : Promise.resolve(),
      redisHandle ? redisHandle.cleanup() : Promise.resolve(),
    ]);
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch(err => {
  console.error('[e2e-api] Fatal startup error:', err);
  process.exit(1);
});
