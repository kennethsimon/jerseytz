import 'server-only';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { readStorefrontOrigin, resolveStorefrontPublicDirectory } from '@jerseytz/config';
import { requireAdminPreview } from '../access';
import { catalogueDirectory, localRepository } from './repository';

export function adminRepository(permission: 'catalogue:read' | 'catalogue:write' = 'catalogue:read') {
  requireAdminPreview(permission);
  return localRepository(catalogueDirectory(process.cwd()));
}

export const storefrontOrigin = () => readStorefrontOrigin();
export const storefrontPublic = () => resolveStorefrontPublicDirectory();
export const localAssetExists = (key: string) =>
  existsSync(/* turbopackIgnore: true */ resolve(/* turbopackIgnore: true */ storefrontPublic(), '.' + key));

export async function localAssets() {
  const { readdir } = await import('node:fs/promises');
  const { isLocalAsset } = await import('./validate');
  const root = storefrontPublic();
  const folders = [
    'campaign',
    'products',
    'storefront',
    'collections',
    'brands',
    'catalogue',
    'catalogue/clubs',
  ];
  const files = await Promise.all(
    folders.map(async folder => {
      const path = `/images/${folder}/`;
      try {
        return (await readdir(resolve(root, '.' + path), { withFileTypes: true })).flatMap(entry =>
          entry.isFile() && isLocalAsset(path + entry.name) ? [path + entry.name] : [],
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      }
    }),
  );
  return files.flat().sort();
}
