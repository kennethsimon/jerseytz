import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const markerFile = join(tmpdir(), 'jerseytz-e2e-active-dir.txt');

function resolveSharedE2eDataDir(): string {
  if (process.env.JERSEYTZ_E2E_DATA_DIR) {
    return process.env.JERSEYTZ_E2E_DATA_DIR;
  }
  if (existsSync(markerFile)) {
    const existing = readFileSync(markerFile, 'utf8').trim();
    if (existing && existing.includes('jerseytz-e2e-data-')) {
      return existing;
    }
  }
  const freshDir = join(tmpdir(), `jerseytz-e2e-data-${process.pid}`);
  mkdirSync(freshDir, { recursive: true, mode: 0o700 });
  writeFileSync(markerFile, freshDir, 'utf8');
  return freshDir;
}

const isolatedDataDir = resolveSharedE2eDataDir();

const devStorefrontOrigin = 'http://127.0.0.1:3100';
const devAdminOrigin = 'http://127.0.0.1:3101';
const prodStorefrontOrigin = 'http://127.0.0.1:3102';
const prodAdminOrigin = 'http://127.0.0.1:3103';

const hasProdBuilds =
  existsSync(join(process.cwd(), 'apps', 'storefront', '.next', 'BUILD_ID')) &&
  existsSync(join(process.cwd(), 'apps', 'admin', '.next', 'BUILD_ID'));

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 45_000,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : [['list']],
  globalSetup: './tests/e2e/fixtures/global-setup.ts',
  globalTeardown: './tests/e2e/fixtures/global-teardown.ts',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'storefront-dev-integration',
      testMatch: ['storefront/**/*.spec.ts', 'integration/dev-sync.spec.ts'],
      use: {
        ...devices['Desktop Chrome'],
        baseURL: devStorefrontOrigin,
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'admin-dev-preview',
      testMatch: ['admin/**/*.spec.ts'],
      use: {
        ...devices['Desktop Chrome'],
        baseURL: devAdminOrigin,
        viewport: { width: 1440, height: 900 },
      },
    },
    ...(hasProdBuilds
      ? [
          {
            name: 'storefront-prod-smoke',
            testMatch: ['storefront/storefront-smoke.spec.ts'],
            grep: /@prod-smoke/,
            use: {
              ...devices['Desktop Chrome'],
              baseURL: prodStorefrontOrigin,
              viewport: { width: 1440, height: 900 },
            },
          },
          {
            name: 'prod-fail-closed',
            testMatch: ['integration/prod-fail-closed.spec.ts'],
            use: {
              ...devices['Desktop Chrome'],
              baseURL: prodStorefrontOrigin,
              viewport: { width: 1440, height: 900 },
            },
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: 'pnpm --filter @jerseytz/storefront dev',
      url: devStorefrontOrigin,
      reuseExistingServer: !process.env.CI,
      timeout: 90_000,
      env: {
        PORT: '3100',
        NEXT_PUBLIC_SITE_URL: devStorefrontOrigin,
        JERSEYTZ_DEV_DATA_DIR: isolatedDataDir,
      },
    },
    {
      command: 'pnpm --filter @jerseytz/admin dev:preview',
      url: `${devAdminOrigin}/admin`,
      reuseExistingServer: !process.env.CI,
      timeout: 90_000,
      env: {
        PORT: '3101',
        JERSEYTZ_ADMIN_PREVIEW: '1',
        JERSEYTZ_STOREFRONT_URL: devStorefrontOrigin,
        NEXT_PUBLIC_ADMIN_URL: devAdminOrigin,
        JERSEYTZ_DEV_DATA_DIR: isolatedDataDir,
      },
    },
    ...(hasProdBuilds
      ? [
          {
            command: 'pnpm --filter @jerseytz/storefront start',
            url: prodStorefrontOrigin,
            reuseExistingServer: false,
            timeout: 60_000,
            env: {
              NODE_ENV: 'production',
              PORT: '3102',
              NEXT_PUBLIC_SITE_URL: prodStorefrontOrigin,
            },
          },
          {
            command: 'pnpm --filter @jerseytz/admin start',
            url: `${prodAdminOrigin}/robots.txt`,
            reuseExistingServer: false,
            timeout: 60_000,
            env: {
              NODE_ENV: 'production',
              PORT: '3103',
            },
          },
        ]
      : []),
  ],
});
