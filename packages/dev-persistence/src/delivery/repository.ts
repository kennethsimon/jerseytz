import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { missingFile } from '../catalogue/repository.ts';
import { initialDeliveryState, type DeliveryState } from './model.ts';
import { DeliveryError } from './operations.ts';

export function localDeliveryRepository(directory: string) {
  const file = join(directory, 'delivery.json');

  async function read(): Promise<DeliveryState> {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as DeliveryState;
    } catch (error) {
      if (missingFile(error)) return initialDeliveryState();
      throw error;
    }
  }

  async function mutate(
    revision: number,
    transform: (state: DeliveryState) => { state: DeliveryState; meta?: Record<string, unknown> },
  ) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const lockFile = join(directory, 'delivery.lock');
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
    if (!lock) throw new DeliveryError('Delivery store is busy. Retry shortly.', 503);
    const temp = join(directory, `delivery-${randomUUID()}.tmp`);
    try {
      const current = await read();
      if (revision !== current.revision)
        throw new DeliveryError(
          'Delivery records changed in another tab. Reload before saving.',
          409,
        );
      const { state: next, meta } = transform(current);
      if (next === current) return { delivery: current, meta };
      next.revision = current.revision + 1;
      await writeFile(temp, JSON.stringify(next), { mode: 0o600 });
      await rename(temp, file);
      return { delivery: next, meta };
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
