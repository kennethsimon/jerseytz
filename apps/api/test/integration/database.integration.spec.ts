import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyPrismaError } from '../../src/common/utils/prisma-error.util.js';
import { appendPoolParameters, redactConnectionUri } from '../../src/config/index.js';
import { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import {
  startIsolatedTestPostgres,
  type IsolatedPostgresHandle,
} from '../helpers/ephemeral-postgres.js';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

describe('PostgreSQL 16 & Prisma integration suite (real database)', () => {
  let pg: IsolatedPostgresHandle;
  let prisma: PrismaService;

  beforeAll(async () => {
    pg = await startIsolatedTestPostgres();
    const url = appendPoolParameters(pg.databaseUrl, 5, 5);
    prisma = new PrismaService({
      url,
      redactedUrl: redactConnectionUri(url),
      poolMax: 5,
      connectTimeoutSeconds: 5,
    });
    await prisma.onModuleInit();
  }, 45_000);

  afterAll(async () => {
    if (prisma) {
      await prisma.onApplicationShutdown('jest-teardown');
    }
    if (pg) {
      await pg.cleanup();
    }
  }, 30_000);

  it('connects to isolated PostgreSQL 16 in UTC timezone and verifies applied migrations', async () => {
    expect(await prisma.ping()).toBe(true);
    expect(prisma.isConnected()).toBe(true);

    const tzResult = await prisma.$queryRaw<Array<{ tz: string }>>`
      SELECT current_setting('TimeZone') AS tz
    `;
    expect(tzResult[0]?.tz).toBe('UTC');

    const migrations = await prisma.$queryRaw<Array<{ migration_name: string }>>`
      SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL
    `;
    expect(migrations.some(m => m.migration_name.includes('init_system_metadata'))).toBe(true);
  });

  it('executes development seed idempotently against test stage and blocks production seeding', async () => {
    execFileSync('npx', ['tsx', 'prisma/seed.ts'], {
      cwd: apiRoot,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        JERSEYTZ_ENV: 'test',
        DATABASE_URL: pg.databaseUrl,
      },
      stdio: 'pipe',
    });

    const seeded = await prisma.systemMetadata.findUnique({
      where: { key: 'platform.foundation' },
    });
    expect(seeded).not.toBeNull();
    expect(seeded?.value).toMatchObject({
      phase: '12.2',
      currency: 'TZS',
      timezone: 'Africa/Dar_es_Salaam',
      stage: 'test',
    });

    expect(() =>
      execFileSync('npx', ['tsx', 'prisma/seed.ts'], {
        cwd: apiRoot,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          JERSEYTZ_ENV: 'production',
          DATABASE_URL: pg.databaseUrl,
        },
        stdio: 'pipe',
      }),
    ).toThrow();
  });

  it('commits atomic multi-write interactive transactions', async () => {
    await prisma.executeTransaction(async tx => {
      await tx.systemMetadata.create({
        data: {
          key: 'tx.commit.alpha',
          value: { step: 1, amountTzs: 85_000 },
        },
      });
      await tx.systemMetadata.create({
        data: {
          key: 'tx.commit.beta',
          value: { step: 2, amountTzs: 90_000 },
        },
      });
    });

    const count = await prisma.systemMetadata.count({
      where: { key: { in: ['tx.commit.alpha', 'tx.commit.beta'] } },
    });
    expect(count).toBe(2);
  });

  it('rolls back all preceding writes when an interactive transaction fails midway', async () => {
    await expect(
      prisma.executeTransaction(async tx => {
        await tx.systemMetadata.create({
          data: {
            key: 'tx.rollback.orphan_check',
            value: { shouldNeverPersist: true },
          },
        });
        throw new Error('Simulated mid-transaction failure');
      }),
    ).rejects.toThrow('Simulated mid-transaction failure');

    const persisted = await prisma.systemMetadata.findUnique({
      where: { key: 'tx.rollback.orphan_check' },
    });
    expect(persisted).toBeNull();
  });

  it('enforces PostgreSQL unique constraints and maps P2002 into a safe 409 CONFLICT', async () => {
    await prisma.systemMetadata.create({
      data: { key: 'unique.guard.key', value: { v: 1 } },
    });

    let caughtError: unknown;
    try {
      await prisma.systemMetadata.create({
        data: { key: 'unique.guard.key', value: { v: 2 } },
      });
    } catch (err) {
      caughtError = err;
    }

    const classified = classifyPrismaError(caughtError);
    expect(classified).toEqual({
      statusCode: 409,
      code: 'CONFLICT',
      publicMessage: 'A record with the provided unique identifier already exists.',
      prismaCode: 'P2002',
    });
  });
});
