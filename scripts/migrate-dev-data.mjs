import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = process.cwd();
const legacyCandidates = [
  resolve(root, 'apps', 'admin', '.catalogue'),
  resolve(root, 'admin', '.catalogue'),
];
const targetDir = process.env.JERSEYTZ_DEV_DATA_DIR
  ? resolve(process.env.JERSEYTZ_DEV_DATA_DIR)
  : resolve(root, '.dev-data');

const force = process.argv.includes('--force');
const sourceDir = legacyCandidates.find(dir => existsSync(dir));

if (!sourceDir) {
  console.log('No legacy .catalogue directory found. Nothing to migrate.');
  process.exit(0);
}

mkdirSync(targetDir, { recursive: true, mode: 0o700 });

let copied = 0;
let skipped = 0;
for (const entry of readdirSync(sourceDir)) {
  const from = join(sourceDir, entry);
  const to = join(targetDir, entry);
  if (existsSync(to) && !force) {
    skipped++;
    continue;
  }
  cpSync(from, to, { recursive: true, force });
  copied++;
}

console.log(
  `Migrated ${copied} item(s) from ${sourceDir} -> ${targetDir} (${skipped} existing item(s) preserved; pass --force to overwrite).`,
);
