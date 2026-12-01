import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { missingFile } from '../catalogue/repository.ts';
import { initialCustomersState, type CustomersState } from './model.ts';
import { CustomerError } from './operations.ts';

export interface CustomersRepository {
  read(): Promise<CustomersState>;
  mutate(
    revision: number,
    transform: (state: CustomersState) => { state: CustomersState; meta?: Record<string, unknown> },
  ): Promise<{ customers: CustomersState; meta?: Record<string, unknown> }>;
}

/**
 * Local development persistence adapter for customers, segments, and support tickets.
 * Stores synthetic development records in `<catalogueDir>/customers.json`.
 * Production deployments must replace this with a transactional PostgreSQL backend
 * with encryption at rest, RBAC, and audit logging.
 */
export function localCustomersRepository(directory: string): CustomersRepository {
  const file = join(directory, 'customers.json');

  async function read(): Promise<CustomersState> {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as CustomersState;
    } catch (error) {
      if (missingFile(error)) return initialCustomersState();
      throw error;
    }
  }

  async function mutate(
    revision: number,
    transform: (state: CustomersState) => { state: CustomersState; meta?: Record<string, unknown> },
  ) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const lockFile = join(directory, 'customers.lock');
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
    if (!lock) throw new CustomerError('Customer store is busy. Retry shortly.', 503);

    const temp = join(directory, `customers-${randomUUID()}.tmp`);
    try {
      const current = await read();
      if (revision !== current.revision) {
        throw new CustomerError(
          'Customer records changed in another tab. Reload before saving.',
          409,
        );
      }
      const { state: next, meta } = transform(current);
      if (next === current) return { customers: current, meta };
      next.revision = current.revision + 1;
      await writeFile(temp, JSON.stringify(next), { mode: 0o600 });
      await rename(temp, file);
      return { customers: next, meta };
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
