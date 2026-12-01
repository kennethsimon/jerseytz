import { spawnSync } from 'node:child_process';

const stage = (process.env.JERSEYTZ_ENV || process.env.NODE_ENV || 'development')
  .trim()
  .toLowerCase();
const dbUrl = process.env.DATABASE_URL || '';
const confirmed = process.argv.includes('--confirm-destructive-reset');

if (stage !== 'development' && stage !== 'test') {
  console.error(
    `[FATAL] db:reset:dev-only is strictly restricted to development/test environments (current stage="${stage}").`,
  );
  process.exit(1);
}

if (!dbUrl) {
  console.error('[FATAL] DATABASE_URL is not set.');
  process.exit(1);
}

let parsed;
try {
  parsed = new URL(dbUrl);
} catch {
  console.error('[FATAL] DATABASE_URL is not a valid URL.');
  process.exit(1);
}

const allowedHosts = new Set(['127.0.0.1', 'localhost', 'postgres']);
if (!allowedHosts.has(parsed.hostname)) {
  console.error(
    `[FATAL] Refusing destructive database reset against non-local host "${parsed.hostname}".`,
  );
  process.exit(1);
}

if (/prod|staging|live/i.test(parsed.pathname)) {
  console.error(
    `[FATAL] Refusing destructive database reset against protected database path "${parsed.pathname}".`,
  );
  process.exit(1);
}

if (!confirmed) {
  console.error(
    '[ABORTED] Destructive operation drops all local tables and data.\n' +
      'Re-run explicitly with: pnpm db:reset:dev-only -- --confirm-destructive-reset',
  );
  process.exit(1);
}

const result = spawnSync('pnpm', ['exec', 'prisma', 'migrate', 'reset', '--force', '--skip-seed'], {
  stdio: 'inherit',
  env: process.env,
});

process.exit(result.status ?? 1);
