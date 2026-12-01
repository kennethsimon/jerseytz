import 'server-only';
import { requireAdminPreview } from '../access';
import { catalogueDirectory, localRepository } from '../catalogue/repository';
import { localAssets, storefrontOrigin } from '../catalogue/server';
import { localInventoryRepository } from './repository';

export function adminInventoryRepository(permission: 'inventory:read' | 'inventory:write' = 'inventory:read') {
  requireAdminPreview(permission);
  const dir = catalogueDirectory(process.cwd());
  return {
    catalogue: localRepository(dir),
    inventory: localInventoryRepository(dir),
  };
}

export async function readInventoryWorkspace() {
  const { catalogue: catRepo, inventory: invRepo } = adminInventoryRepository('inventory:read');
  const [catalogue, assets] = await Promise.all([catRepo.read(), localAssets()]);
  const inventory = await invRepo.read(catalogue);
  return {
    catalogue,
    inventory,
    assets,
    storefront: storefrontOrigin().replace(/\/$/, ''),
  };
}
