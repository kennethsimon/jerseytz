import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

export type AppRuntimeEnvironment = 'development' | 'test' | 'staging' | 'production';

export function resolveRuntimeEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): AppRuntimeEnvironment {
  const explicit = env.JERSEYTZ_ENV?.trim().toLowerCase();
  if (explicit === 'staging') return 'staging';
  if (explicit === 'production') return 'production';
  if (explicit === 'test') return 'test';
  if (explicit === 'development') return 'development';

  if (env.NODE_ENV === 'production') return 'production';
  if (env.NODE_ENV === 'test') return 'test';
  return 'development';
}

/**
 * Throws if dangerous development preview or mock payment flags are enabled in staging/production.
 */
export function assertProductionSafetyInvariants(env: NodeJS.ProcessEnv = process.env): void {
  const runtime = resolveRuntimeEnvironment(env);
  if (runtime === 'production' || runtime === 'staging') {
    if (env.JERSEYTZ_ADMIN_PREVIEW === '1') {
      throw new Error(
        `Fatal configuration error: JERSEYTZ_ADMIN_PREVIEW=1 is forbidden when runtime environment is "${runtime}".`,
      );
    }
    if (env.JERSEYTZ_SIMULATE_PAYMENTS === 'true') {
      throw new Error(
        `Fatal configuration error: JERSEYTZ_SIMULATE_PAYMENTS=true is forbidden when runtime environment is "${runtime}".`,
      );
    }
  }
}

export function isAdminPreviewEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  assertProductionSafetyInvariants(env);
  return env.NODE_ENV === 'development' && env.JERSEYTZ_ADMIN_PREVIEW === '1';
}

export function isPaymentSimulationEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  assertProductionSafetyInvariants(env);
  if (env.NODE_ENV === 'development') return true;
  if (env.NODE_ENV === 'test' && env.JERSEYTZ_SIMULATE_PAYMENTS === 'true') return true;
  return false;
}

export function parseOptionalOriginUrl(
  raw: string | undefined,
  envName: string,
): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid URL in ${envName}: "${trimmed}". Expected an http(s) origin.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol in ${envName}: "${parsed.protocol}".`);
  }
  return parsed.origin;
}

export function readStorefrontOrigin(env: NodeJS.ProcessEnv = process.env): string {
  return (
    parseOptionalOriginUrl(env.NEXT_PUBLIC_SITE_URL, 'NEXT_PUBLIC_SITE_URL') ??
    parseOptionalOriginUrl(env.JERSEYTZ_STOREFRONT_URL, 'JERSEYTZ_STOREFRONT_URL') ??
    'http://127.0.0.1:3000'
  );
}

export function readAdminOrigin(env: NodeJS.ProcessEnv = process.env): string {
  return (
    parseOptionalOriginUrl(env.NEXT_PUBLIC_ADMIN_URL, 'NEXT_PUBLIC_ADMIN_URL') ??
    'http://127.0.0.1:3001'
  );
}

export function findMonorepoRoot(startDir: string = process.cwd()): string {
  let current = resolve(/* turbopackIgnore: true */ startDir);
  for (let depth = 0; depth < 8; depth++) {
    if (
      existsSync(
        /* turbopackIgnore: true */ join(
          /* turbopackIgnore: true */ current,
          'pnpm-workspace.yaml',
        ),
      )
    ) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return resolve(/* turbopackIgnore: true */ startDir);
}

/**
 * Resolves the shared local development JSON persistence directory consistently
 * regardless of whether the caller is `apps/storefront`, `apps/admin`, or a test runner.
 *
 * Precedence:
 * 1. `JERSEYTZ_DEV_DATA_DIR` (must be absolute)
 * 2. `JERSEYTZ_CATALOGUE_DIR` (legacy alias preserved for backward compatibility; must be absolute)
 * 3. `<monorepo-root>/.dev-data` (falling back to legacy `<monorepo-root>/apps/admin/.catalogue` only if `.dev-data` does not exist yet and legacy data exists)
 */
export function resolveDevDataDirectory(
  startDir: string = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
): string {
  const configured = env.JERSEYTZ_DEV_DATA_DIR?.trim() || env.JERSEYTZ_CATALOGUE_DIR?.trim();
  if (configured) {
    if (!isAbsolute(configured)) {
      throw new Error(
        'JERSEYTZ_DEV_DATA_DIR (or legacy JERSEYTZ_CATALOGUE_DIR) must be an absolute path.',
      );
    }
    return configured;
  }

  const root = findMonorepoRoot(startDir);
  const canonical = join(/* turbopackIgnore: true */ root, '.dev-data');
  if (existsSync(/* turbopackIgnore: true */ canonical)) return canonical;

  const legacyAdminCatalogue = join(
    /* turbopackIgnore: true */ root,
    'apps',
    'admin',
    '.catalogue',
  );
  if (existsSync(/* turbopackIgnore: true */ legacyAdminCatalogue)) return legacyAdminCatalogue;

  return canonical;
}

export function resolveStorefrontPublicDirectory(
  startDir: string = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
): string {
  const configured = env.JERSEYTZ_STOREFRONT_PUBLIC_DIR?.trim();
  if (configured) {
    if (!isAbsolute(configured)) {
      throw new Error('JERSEYTZ_STOREFRONT_PUBLIC_DIR must be an absolute path.');
    }
    return configured;
  }
  const root = findMonorepoRoot(startDir);
  return join(/* turbopackIgnore: true */ root, 'apps', 'storefront', 'public');
}
