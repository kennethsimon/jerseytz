import 'server-only';
import { apiInventoryWorkspace } from './backend';
import { readBackendStaffAuthStage } from '../settings/server';
import { requireAdminPreview } from '../access';
import { catalogueDirectory, localRepository } from '../catalogue/repository';
import { localAssets, storefrontOrigin } from '../catalogue/server';
import { localInventoryRepository } from './repository';

export function adminInventoryRepository(
  permission: 'inventory:read' | 'inventory:write' = 'inventory:read',
) {
  requireAdminPreview(permission);
  const dir = catalogueDirectory(process.cwd());
  return {
    catalogue: localRepository(dir),
    inventory: localInventoryRepository(dir),
  };
}

export async function readInventoryWorkspace() {
  const auth = await readBackendStaffAuthStage();
  if (auth.stage === 'full')
    return {
      ...(await apiInventoryWorkspace(auth)),
      assets: [],
      storefront: storefrontOrigin().replace(/\/$/, ''),
    };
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
