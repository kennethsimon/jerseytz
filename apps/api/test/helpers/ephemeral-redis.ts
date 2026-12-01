import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { Redis } from 'ioredis';

export interface IsolatedRedisHandle {
  redisUrl: string;
  keyPrefix: string;
  mode: 'external-namespace' | 'ephemeral-server';
  cleanup: () => Promise<void>;
}

function findRedisServerBinary(): string | null {
  if (process.env.REDIS_SERVER_BIN && existsSync(process.env.REDIS_SERVER_BIN)) {
    return process.env.REDIS_SERVER_BIN;
  }
  const candidates = [
    '/opt/homebrew/bin/redis-server',
    '/usr/local/bin/redis-server',
    '/usr/bin/redis-server',
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  try {
    return execFileSync('which', ['redis-server'], { encoding: 'utf8' }).trim() || null;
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

export async function startIsolatedTestRedis(): Promise<IsolatedRedisHandle> {
  const keyPrefix = `jtz:test:${randomUUID().slice(0, 8)}:`;

  // 1. CI / Docker Compose external Redis mode (isolated key prefix cleaned up in teardown)
  const externalRedisUrl = process.env.TEST_REDIS_URL?.trim();
  if (externalRedisUrl) {
    return {
      redisUrl: externalRedisUrl,
      keyPrefix,
      mode: 'external-namespace',
      cleanup: async () => {
        const client = new Redis(externalRedisUrl, { maxRetriesPerRequest: 1 });
        try {
          let cursor = '0';
          do {
            const [nextCursor, keys] = await client.scan(
              cursor,
              'MATCH',
              `${keyPrefix.replace(/:$/, '')}*`,
              'COUNT',
              200,
            );
            cursor = nextCursor;
            if (keys.length > 0) {
              await client.del(...keys);
            }
          } while (cursor !== '0');
        } finally {
          await client.quit().catch(() => client.disconnect());
        }
      },
    };
  }

  // 2. Local ephemeral redis-server process on loopback
  const redisBin = findRedisServerBinary();
  if (!redisBin) {
    throw new Error(
      'Real Redis integration testing requires either TEST_REDIS_URL (Docker/CI) or a redis-server binary (REDIS_SERVER_BIN / PATH).',
    );
  }

  const workDir = mkdtempSync(resolve(tmpdir(), 'jerseytz-redis-test-'));
  const port = await allocateFreeLoopbackPort();
  const redisUrl = `redis://127.0.0.1:${port}`;

  const dyldLibPath = process.env.REDIS_DYLD_LIBRARY_PATH || process.env.DYLD_LIBRARY_PATH;
  const proc: ChildProcess = spawn(
    redisBin,
    [
      '--bind',
      '127.0.0.1',
      '--port',
      String(port),
      '--save',
      '',
      '--appendonly',
      'no',
      '--dir',
      workDir,
      '--loglevel',
      'warning',
    ],
    {
      stdio: 'pipe',
      env: {
        ...process.env,
        ...(dyldLibPath ? { DYLD_LIBRARY_PATH: dyldLibPath } : {}),
      },
    },
  );

  try {
    const probe = new Redis(redisUrl, { lazyConnect: true, retryStrategy: () => null });
    probe.on('error', () => undefined);
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      try {
        await probe.connect();
        if ((await probe.ping()) === 'PONG') {
          ready = true;
          break;
        }
      } catch {
        probe.disconnect();
        await new Promise(r => setTimeout(r, 75));
      }
    }
    await probe.quit().catch(() => probe.disconnect());

    if (!ready) {
      throw new Error(`Timed out waiting for ephemeral redis-server on ${redisUrl}`);
    }

    return {
      redisUrl,
      keyPrefix,
      mode: 'ephemeral-server',
      cleanup: async () => {
        if (!proc.killed) {
          proc.kill('SIGTERM');
          await new Promise<void>(done => {
            const timer = setTimeout(() => {
              if (!proc.killed) proc.kill('SIGKILL');
              done();
            }, 2000);
            proc.once('exit', () => {
              clearTimeout(timer);
              done();
            });
          });
        }
        rmSync(workDir, { recursive: true, force: true });
      },
    };
  } catch (error) {
    if (!proc.killed) proc.kill('SIGKILL');
    rmSync(workDir, { recursive: true, force: true });
    throw error;
  }
}
