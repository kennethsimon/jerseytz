import { spawn, spawnSync } from 'node:child_process';

const prep = spawnSync('pnpm', ['build:packages'], {
  stdio: 'inherit',
  env: process.env,
});
if (prep.status && prep.status !== 0) {
  process.exit(prep.status);
}

const frontendOnly = process.argv.includes('--frontend-only');
const storefrontPort = process.env.STOREFRONT_PORT || '3000';
const adminPort = process.env.ADMIN_PORT || '3001';
const apiPort = process.env.API_PORT || '3002';

const specs = [
  ...(frontendOnly
    ? []
    : [
        {
          args: ['--filter', '@jerseytz/api', 'dev'],
          env: { ...process.env, API_PORT: apiPort },
        },
      ]),
  {
    args: ['--filter', '@jerseytz/storefront', 'dev'],
    env: { ...process.env, PORT: storefrontPort },
  },
  {
    args: ['--filter', '@jerseytz/admin', 'dev:preview'],
    env: { ...process.env, PORT: adminPort },
  },
];

const children = specs.map(spec =>
  spawn('pnpm', spec.args, {
    stdio: 'inherit',
    env: spec.env,
  }),
);

let shuttingDown = false;

function shutdown(signal = 'SIGTERM') {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill(signal);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

for (const child of children) {
  child.on('exit', code => {
    if (!shuttingDown && code && code !== 0) {
      shutdown('SIGTERM');
      process.exitCode = code;
    }
  });
}
