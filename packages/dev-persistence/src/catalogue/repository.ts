import { resolveDevDataDirectory } from '@jerseytz/config';
import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { initialCatalogue, modules, type Catalogue } from './model.ts';
import { isLocalAsset, uploadedMediaKey, validateCatalogue } from './validate.ts';

export interface CatalogueRepository {
  read(): Promise<Catalogue>;
  save(revision: number, data: unknown): Promise<Catalogue>;
}

export class CatalogueError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const missingFile = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT';

export function catalogueDirectory(startDir: string = process.cwd()) {
  return resolveDevDataDirectory(startDir);
}

export function localRepository(directory: string): CatalogueRepository {
  const file = join(directory, 'catalogue.json');

  async function read() {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as Catalogue;
    } catch (error) {
      if (missingFile(error)) return initialCatalogue();
      throw error;
    }
  }

  async function save(revision: number, candidate: unknown) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const lockFile = join(directory, 'catalogue.lock');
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
    if (!lock) throw new CatalogueError('The catalogue is busy. Retry your save shortly.', 503);
    const temp = join(directory, `catalogue-${randomUUID()}.tmp`);
    try {
      const current = await read();
      if (revision !== current.revision)
        throw new CatalogueError(
          'The catalogue changed in another tab. Reload before saving again.',
          409,
        );
      const error = validateCatalogue(candidate, current);
      if (error) throw new CatalogueError(error);
      const next = candidate as Catalogue;
      const assetKeys = new Set([
        ...next.products.flatMap(record => record.media.map(media => media.key)),
        ...[...next.collections, ...next.teams, ...next.leagues, ...next.brands].flatMap(record =>
          record.image ? [record.image.key] : [],
        ),
      ]);
      for (const key of assetKeys)
        if (!key.startsWith('/')) {
          try {
            await stat(join(directory, 'media', key));
          } catch (error) {
            if (missingFile(error))
              throw new CatalogueError(
                'An uploaded image is missing. Remove it or upload it again.',
              );
            throw error;
          }
        }
      const now = new Date().toISOString();
      for (const module of modules) {
        for (const row of next[module]) {
          const before = current[module].find(item => item.id === row.id);
          row.updatedAt = before?.updatedAt ?? null;
          if (JSON.stringify(before) !== JSON.stringify(row)) row.updatedAt = now;
          if ('createdAt' in row && !before) row.createdAt = now;
        }
      }
      next.revision = current.revision + 1;
      await writeFile(temp, JSON.stringify(next), { mode: 0o600 });
      await rename(temp, file);
      return next;
    } finally {
      await lock.close();
      await unlink(lockFile);
      await unlink(temp).catch(error => {
        if (!missingFile(error)) throw error;
      });
    }
  }
  return { read, save };
}

export const maxMediaBytes = 5 * 1024 * 1024;

export async function saveMedia(directory: string, bytes: Uint8Array) {
  if (!bytes.length || bytes.length > maxMediaBytes)
    throw new CatalogueError('Choose an image up to 5 MB.');
  const header = Buffer.from(bytes.subarray(0, 12));
  const type = header.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    ? 'jpg'
    : header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ? 'png'
      : header.subarray(0, 4).toString() === 'RIFF' && header.subarray(8).toString() === 'WEBP'
        ? 'webp'
        : ['GIF87a', 'GIF89a'].includes(header.subarray(0, 6).toString())
          ? 'gif'
          : undefined;
  if (!type) throw new CatalogueError('Use a JPEG, PNG, WebP or GIF image.');
  const key = `${createHash('sha256').update(bytes).digest('hex')}.${type}`;
  const dir = join(directory, 'media');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  try {
    await writeFile(join(dir, key), bytes, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  return key;
}

export async function readMedia(directory: string, key: string, storefrontPublic?: string) {
  const uploaded = uploadedMediaKey.test(key);
  if (!uploaded && !(storefrontPublic && isLocalAsset(key))) return undefined;
  const path = uploaded ? join(directory, 'media', key) : resolve(storefrontPublic!, '.' + key);
  try {
    const bytes = await readFile(path);
    const extension = key.split('.').at(-1);
    const type = extension === 'jpg' ? 'jpeg' : extension === 'svg' ? 'svg+xml' : extension;
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': `image/${type}`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    if (!missingFile(error)) throw error;
  }
}
