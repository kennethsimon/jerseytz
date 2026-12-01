import { spawn } from 'node:child_process';

const storefrontPort = process.env.STOREFRONT_PORT || '3000';
const adminPort = process.env.ADMIN_PORT || '3001';

const children = [
  spawn('pnpm', ['--filter', '@jerseytz/storefront', 'dev'], {
    stdio: 'inherit',
    env: { ...process.env, PORT: storefrontPort },
  }),
  spawn('pnpm', ['--filter', '@jerseytz/admin', 'dev:preview'], {
    stdio: 'inherit',
    env: { ...process.env, PORT: adminPort },
  }),
];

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
