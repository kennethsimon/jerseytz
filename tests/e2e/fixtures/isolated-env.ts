import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function createIsolatedE2eDataDir(): string {
  return mkdtempSync(join(tmpdir(), 'jerseytz-e2e-data-'));
}

export function cleanupIsolatedE2eDataDir(dir: string | undefined): void {
  if (!dir || !dir.includes('jerseytz-e2e-data-')) return;
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup of temp directory
  }
}
