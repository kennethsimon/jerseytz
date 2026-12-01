import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { missingFile } from '../catalogue/repository.ts';
import { initialStorefrontCmsState, type StorefrontCmsState } from './model.ts';
import { StorefrontCmsError } from './operations.ts';

export function localStorefrontRepository(directory: string) {
  const file = join(directory, 'storefront-cms.json');

  async function read(): Promise<StorefrontCmsState> {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as StorefrontCmsState;
    } catch (error) {
      if (missingFile(error)) return initialStorefrontCmsState();
      throw error;
    }
  }

  async function mutate(
    revision: number,
    transform: (state: StorefrontCmsState) => {
      state: StorefrontCmsState;
      meta?: Record<string, unknown>;
    },
  ) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const lockFile = join(directory, 'storefront-cms.lock');
    let lock;
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        lock = await open(lockFile, 'wx', 0o600);
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        const info = await stat(lockFile).catch(() => null);
        if (info && Date.now() - info.mtimeMs > 15_000) {
          await unlink(lockFile).catch(() => undefined);
          continue;
        }
        await new Promise(done => setTimeout(done, 40));
      }
    }
    if (!lock) throw new StorefrontCmsError('Storefront CMS store is busy. Retry shortly.', 503);
    const temp = join(directory, `storefront-cms-${randomUUID()}.tmp`);
    try {
      const current = await read();
      if (revision !== current.revision)
        throw new StorefrontCmsError(
          'Storefront CMS changed in another tab. Reload before saving.',
          409,
        );
      const { state: next, meta } = transform(current);
      if (next === current) return { storefront: current, meta };
      next.revision = current.revision + 1;
      await writeFile(temp, JSON.stringify(next), { mode: 0o600 });
      await rename(temp, file);
      return { storefront: next, meta };
    } finally {
      await lock.close();
      await unlink(lockFile).catch(() => undefined);
      await unlink(temp).catch(error => {
        if (!missingFile(error)) throw error;
      });
    }
  }

  return { read, mutate };
}
