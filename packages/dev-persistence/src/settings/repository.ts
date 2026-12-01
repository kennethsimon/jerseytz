import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { missingFile } from '../catalogue/repository.ts';
import { initialSystemSettingsState, type SystemSettingsState } from './model.ts';
import { SettingsError } from './operations.ts';

export function localSettingsRepository(directory: string) {
  const file = join(directory, 'settings.json');

  async function read(): Promise<SystemSettingsState> {
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8')) as Partial<SystemSettingsState>;
      const base = initialSystemSettingsState();
      return {
        ...base,
        ...parsed,
        general: { ...base.general, ...(parsed.general ?? {}) },
        business: { ...base.business, ...(parsed.business ?? {}) },
        localization: { ...base.localization, ...(parsed.localization ?? {}) },
        taxes: { ...base.taxes, ...(parsed.taxes ?? {}) },
        orders: { ...base.orders, ...(parsed.orders ?? {}) },
        checkout: {
          ...base.checkout,
          ...(parsed.checkout ?? {}),
          marketingConsentDefaultOptIn: false,
        },
        customers: { ...base.customers, ...(parsed.customers ?? {}) },
        personalization: { ...base.personalization, ...(parsed.personalization ?? {}) },
        security: { ...base.security, ...(parsed.security ?? {}) },
        features: { ...base.features, ...(parsed.features ?? {}) },
        maintenance: { ...base.maintenance, ...(parsed.maintenance ?? {}) },
        dataRetention: { ...base.dataRetention, ...(parsed.dataRetention ?? {}) },
      };
    } catch (error) {
      if (missingFile(error)) return initialSystemSettingsState();
      throw error;
    }
  }

  async function mutate(
    revision: number,
    transform: (state: SystemSettingsState) => {
      state: SystemSettingsState;
      meta?: Record<string, unknown>;
    },
  ) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const lockFile = join(directory, 'settings.lock');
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
    if (!lock) throw new SettingsError('Settings store is busy. Retry shortly.', 503);
    const temp = join(directory, `settings-${randomUUID()}.tmp`);
    try {
      const current = await read();
      if (revision !== current.revision) {
        throw new SettingsError('Settings changed in another tab. Reload before saving.', 409);
      }
      const { state: next, meta } = transform(current);
      if (next === current) return { settings: current, meta };
      next.revision = current.revision + 1;
      await writeFile(temp, JSON.stringify(next), { mode: 0o600 });
      await rename(temp, file);
      return { settings: next, meta };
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
