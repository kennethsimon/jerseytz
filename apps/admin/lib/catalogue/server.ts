import 'server-only';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { readStorefrontOrigin, resolveStorefrontPublicDirectory } from '@jerseytz/config';
import type { paths } from '@jerseytz/api-client/schema';
import { readBackendStaffAuthStage } from '../settings/server';
import type { Catalogue } from './model';
import { requireAdminPreview } from '../access';
import { catalogueDirectory, localRepository } from './repository';

export function adminRepository(
  permission: 'catalogue:read' | 'catalogue:write' = 'catalogue:read',
) {
  requireAdminPreview(permission);
  return localRepository(catalogueDirectory(process.cwd()));
}

export const storefrontOrigin = () => readStorefrontOrigin();
export const storefrontPublic = () => resolveStorefrontPublicDirectory();
export const localAssetExists = (key: string) =>
  existsSync(
    /* turbopackIgnore: true */ resolve(/* turbopackIgnore: true */ storefrontPublic(), '.' + key),
  );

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

export async function readBackendCatalogue() {
  const auth = await readBackendStaffAuthStage();
  if (auth.stage !== 'full') return undefined;
  const path = '/api/v1/admin/catalogue/workspace' satisfies keyof paths;
  const base = (
    process.env.INTERNAL_API_BASE_URL ||
    process.env.JERSEYTZ_API_URL ||
    'http://127.0.0.1:3002'
  ).replace(/\/+$/, '');
  const response = await fetch(base + path, {
    headers: { Cookie: auth.cookieHeader },
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 403)
    throw new Error('You do not have access to the administrative catalogue.');
  if (!response.ok) throw new Error('The administrative catalogue service is unavailable.');
  return (await response.json()) as Catalogue;
}
