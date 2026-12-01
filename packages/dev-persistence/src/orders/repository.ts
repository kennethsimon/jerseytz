import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Catalogue } from '../catalogue/model.ts';
import { missingFile } from '../catalogue/repository.ts';
import type { InventoryState } from '../inventory/model.ts';
import { localInventoryRepository } from '../inventory/repository.ts';
import { initialOrdersState, type OrdersState } from './model.ts';
import { OrderError } from './operations.ts';

export interface OrdersRepository {
  read(): Promise<OrdersState>;
  mutate(
    revision: number,
    catalogue: Catalogue,
    transform: (
      orders: OrdersState,
      inventory: InventoryState,
    ) => { orders: OrdersState; inventory: InventoryState; meta?: Record<string, unknown> },
  ): Promise<{ orders: OrdersState; inventory: InventoryState; meta?: Record<string, unknown> }>;
}

/**
 * Local development persistence adapter for orders, drafts, personalization jobs, and returns.
 * Stores state in `<catalogueDir>/orders.json` with atomic temp-file renames, lockfile protection,
 * and optimistic revision checks.
 *
 * Production limitation:
 * Multi-file writes (orders.json + inventory.json) are sequential on disk, not ACID database
 * transactions. Production must execute order + inventory reservation/deduction inside a single
 * relational database transaction.
 */
export function localOrdersRepository(directory: string): OrdersRepository {
  const file = join(directory, 'orders.json');

  async function read(): Promise<OrdersState> {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as OrdersState;
    } catch (error) {
      if (missingFile(error)) return initialOrdersState();
      throw error;
    }
  }

  async function mutate(
    revision: number,
    catalogue: Catalogue,
    transform: (
      orders: OrdersState,
      inventory: InventoryState,
    ) => { orders: OrdersState; inventory: InventoryState; meta?: Record<string, unknown> },
  ) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const lockFile = join(directory, 'orders.lock');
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
    if (!lock) throw new OrderError('Orders store is busy. Retry shortly.', 503);

    const temp = join(directory, `orders-${randomUUID()}.tmp`);
    try {
      const currentOrders = await read();
      if (revision !== currentOrders.revision) {
        throw new OrderError('Orders changed in another tab. Reload before saving.', 409);
      }
      const invRepo = localInventoryRepository(directory);
      const currentInventory = await invRepo.read(catalogue);

      const {
        orders: nextOrders,
        inventory: nextInventory,
        meta,
      } = transform(currentOrders, currentInventory);
      if (nextOrders === currentOrders && nextInventory === currentInventory) {
        return { orders: currentOrders, inventory: currentInventory, meta };
      }

      let persistedInventory = currentInventory;
      if (JSON.stringify(nextInventory) !== JSON.stringify(currentInventory)) {
        const res = await invRepo.mutate(currentInventory.revision, catalogue, () => nextInventory);
        persistedInventory = res.inventory;
      }

      nextOrders.revision = currentOrders.revision + 1;
      await writeFile(temp, JSON.stringify(nextOrders), { mode: 0o600 });
      await rename(temp, file);
      return { orders: nextOrders, inventory: persistedInventory, meta };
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
