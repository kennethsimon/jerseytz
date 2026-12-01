import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Catalogue } from '../catalogue/model.ts';
import { missingFile } from '../catalogue/repository.ts';
import type { OrdersState } from '../orders/model.ts';
import { localOrdersRepository } from '../orders/repository.ts';
import { initialPaymentsState, type PaymentsState } from './model.ts';
import { PaymentError } from './operations.ts';

export function localPaymentsRepository(directory: string) {
  const file = join(directory, 'payments.json');

  async function read(): Promise<PaymentsState> {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as PaymentsState;
    } catch (error) {
      if (missingFile(error)) return initialPaymentsState();
      throw error;
    }
  }

  async function mutate(
    revision: number,
    catalogue: Catalogue,
    transform: (
      payments: PaymentsState,
      orders: OrdersState,
    ) => { payments: PaymentsState; orders: OrdersState; meta?: Record<string, unknown> },
  ) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const lockFile = join(directory, 'payments.lock');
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
    if (!lock) throw new PaymentError('Payments store is busy. Retry shortly.', 503);
    const temp = join(directory, `payments-${randomUUID()}.tmp`);
    try {
      const currentPayments = await read();
      if (revision !== currentPayments.revision)
        throw new PaymentError('Payments changed in another tab. Reload before saving.', 409);
      const ordRepo = localOrdersRepository(directory);
      const currentOrders = await ordRepo.read();
      const {
        payments: nextPayments,
        orders: nextOrders,
        meta,
      } = transform(currentPayments, currentOrders);
      if (nextPayments === currentPayments && nextOrders === currentOrders) {
        return { payments: currentPayments, orders: currentOrders, meta };
      }
      let persistedOrders = currentOrders;
      if (JSON.stringify(nextOrders) !== JSON.stringify(currentOrders)) {
        const res = await ordRepo.mutate(currentOrders.revision, catalogue, (_, inv) => ({
          orders: nextOrders,
          inventory: inv,
        }));
        persistedOrders = res.orders;
      }
      nextPayments.revision = currentPayments.revision + 1;
      await writeFile(temp, JSON.stringify(nextPayments), { mode: 0o600 });
      await rename(temp, file);
      return { payments: nextPayments, orders: persistedOrders, meta };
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
