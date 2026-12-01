import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Catalogue } from '../catalogue/model.ts';
import { localRepository, missingFile } from '../catalogue/repository.ts';
import { initialInventory, type InventoryState } from './model.ts';
import { InventoryError, syncCatalogueWithInventory } from './operations.ts';

export interface InventoryRepository {
  read(catalogue?: Catalogue): Promise<InventoryState>;
  mutate(
    revision: number,
    catalogue: Catalogue,
    transform: (current: InventoryState) => InventoryState,
    options?: { syncCatalogue?: boolean },
  ): Promise<{ inventory: InventoryState; catalogue: Catalogue }>;
}

/**
 * Local development persistence adapter for inventory.
 * Stores state in `<catalogueDir>/inventory.json` using atomic temp-file renames
 * and an exclusive lockfile with stale-lock recovery.
 *
 * Concurrency & transaction limitation:
 * This adapter is intended strictly for single-machine local development.
 * Production deployments must replace this with a transactional database backend.
 */
export function localInventoryRepository(directory: string): InventoryRepository {
  const file = join(directory, 'inventory.json');

  async function read(catalogue?: Catalogue): Promise<InventoryState> {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as InventoryState;
    } catch (error) {
      if (missingFile(error)) return initialInventory(catalogue);
      throw error;
    }
  }

  async function mutate(
    revision: number,
    catalogue: Catalogue,
    transform: (current: InventoryState) => InventoryState,
    options: { syncCatalogue?: boolean } = {},
  ): Promise<{ inventory: InventoryState; catalogue: Catalogue }> {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const lockFile = join(directory, 'inventory.lock');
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
    if (!lock) throw new InventoryError('Inventory is busy. Retry shortly.', 503);

    const temp = join(directory, `inventory-${randomUUID()}.tmp`);
    try {
      const current = await read(catalogue);
      if (revision !== current.revision) {
        throw new InventoryError(
          'Inventory changed in another tab. Reload before applying changes.',
          409,
        );
      }
      const next = transform(current);
      if (next === current) {
        return { inventory: current, catalogue };
      }
      next.revision = current.revision + 1;

      let updatedCatalogue = catalogue;
      if (options.syncCatalogue !== false) {
        const catalogueRepo = localRepository(directory);
        const latestCatalogue = await catalogueRepo.read();
        const synced = syncCatalogueWithInventory(latestCatalogue, next);
        if (JSON.stringify(synced) !== JSON.stringify(latestCatalogue)) {
          updatedCatalogue = await catalogueRepo.save(latestCatalogue.revision, synced);
        } else {
          updatedCatalogue = latestCatalogue;
        }
      }

      await writeFile(temp, JSON.stringify(next), { mode: 0o600 });
      await rename(temp, file);
      return { inventory: next, catalogue: updatedCatalogue };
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
