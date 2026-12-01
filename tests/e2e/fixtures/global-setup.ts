import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default async function globalSetup() {
  const markerFile = join(tmpdir(), 'jerseytz-e2e-active-dir.txt');
  if (!existsSync(markerFile)) return;
  const dir = readFileSync(markerFile, 'utf8').trim();
  if (dir && dir.includes('jerseytz-e2e-data-')) {
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
}
