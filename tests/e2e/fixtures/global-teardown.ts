import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default async function globalTeardown() {
  const markerFile = join(tmpdir(), 'jerseytz-e2e-active-dir.txt');
  if (!existsSync(markerFile)) return;
  try {
    const dir = readFileSync(markerFile, 'utf8').trim();
    if (dir && dir.includes('jerseytz-e2e-data-') && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
    rmSync(markerFile, { force: true });
  } catch {
    // Best-effort cleanup
  }
}
