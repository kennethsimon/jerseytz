import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export interface IsolatedPostgresHandle {
  databaseUrl: string;
  mode: 'external-schema' | 'ephemeral-cluster';
  cleanup: () => Promise<void>;
}

function findPostgresBinary(name: string): string | null {
  const candidates = [
    `/opt/homebrew/opt/postgresql@16/bin/${name}`,
    `/opt/homebrew/bin/${name}`,
    `/usr/local/opt/postgresql@16/bin/${name}`,
    `/usr/lib/postgresql/16/bin/${name}`,
    `/usr/bin/${name}`,
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  try {
    return execFileSync('which', [name], { encoding: 'utf8' }).trim() || null;
  } catch {
    return null;
  }
}

async function allocateFreeLoopbackPort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('Unable to allocate ephemeral TCP port'));
        return;
      }
      const port = addr.port;
      server.close(() => resolvePort(port));
    });
    server.on('error', reject);
  });
}

export async function startIsolatedTestPostgres(): Promise<IsolatedPostgresHandle> {
  // 1. CI / Docker Compose external PostgreSQL mode (isolated schema per suite)
  const externalBaseUrl = process.env.TEST_DATABASE_URL?.trim();
  if (externalBaseUrl) {
    const schemaName = `test_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const url = new URL(externalBaseUrl);
    url.searchParams.set('schema', schemaName);
    const databaseUrl = url.toString();

    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: apiRoot,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    });

    return {
      databaseUrl,
      mode: 'external-schema',
      cleanup: async () => {
        const adminClient = new PrismaClient({ datasources: { db: { url: externalBaseUrl } } });
        try {
          await adminClient.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
        } finally {
          await adminClient.$disconnect();
        }
      },
    };
  }

  // 2. Local ephemeral PostgreSQL 16 cluster via initdb + pg_ctl (100% isolated from dev DB)
  const initdbBin = findPostgresBinary('initdb');
  const pgCtlBin = findPostgresBinary('pg_ctl');
  const createdbBin = findPostgresBinary('createdb');

  if (!initdbBin || !pgCtlBin || !createdbBin) {
    throw new Error(
      'Real PostgreSQL integration testing requires either TEST_DATABASE_URL (Docker/CI) or local PostgreSQL 16 binaries (initdb, pg_ctl, createdb).',
    );
  }

  const dataDir = mkdtempSync(resolve(tmpdir(), 'jerseytz-pg16-test-'));
  const socketDir = mkdtempSync(resolve(tmpdir(), 'jerseytz-pgsock-'));
  const port = await allocateFreeLoopbackPort();
  const logFile = resolve(dataDir, 'postgres.log');

  try {
    execFileSync(
      initdbBin,
      ['-D', dataDir, '-U', 'jerseytz_test', '-A', 'trust', '--encoding=UTF8', '--no-locale'],
      { stdio: 'pipe', env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } },
    );

    const pgOptions = `-F -p ${port} -c listen_addresses=127.0.0.1 -k ${socketDir} -c timezone=UTC`;
    execFileSync(pgCtlBin, ['-D', dataDir, '-l', logFile, '-o', pgOptions, '-w', 'start'], {
      stdio: 'pipe',
      env: { ...process.env, TZ: 'UTC' },
    });

    execFileSync(
      createdbBin,
      ['-h', '127.0.0.1', '-p', String(port), '-U', 'jerseytz_test', 'jerseytz_integration'],
      { stdio: 'pipe' },
    );

    const databaseUrl = `postgresql://jerseytz_test@127.0.0.1:${port}/jerseytz_integration?schema=public`;

    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: apiRoot,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    });

    return {
      databaseUrl,
      mode: 'ephemeral-cluster',
      cleanup: async () => {
        try {
          execFileSync(pgCtlBin, ['-D', dataDir, '-m', 'immediate', '-w', 'stop'], {
            stdio: 'pipe',
          });
        } catch {
          // Best-effort stop if already stopped
        }
        rmSync(dataDir, { recursive: true, force: true });
        rmSync(socketDir, { recursive: true, force: true });
      },
    };
  } catch (error) {
    try {
      execFileSync(pgCtlBin, ['-D', dataDir, '-m', 'immediate', 'stop'], { stdio: 'ignore' });
    } catch {
      // Ignore
    }
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(socketDir, { recursive: true, force: true });
    throw error;
  }
}
