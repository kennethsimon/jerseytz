import 'server-only';
import { requireAdminPreview } from '../access';
import { catalogueDirectory, localRepository } from '../catalogue/repository';
import { localAssets, storefrontOrigin } from '../catalogue/server';
import { localInventoryRepository } from '../inventory/repository';
import { localOrdersRepository } from './repository';

export function adminOrdersRepository(permission: 'orders:read' | 'orders:write' = 'orders:read') {
  requireAdminPreview(permission);
  const dir = catalogueDirectory(process.cwd());
  return {
    catalogue: localRepository(dir),
    inventory: localInventoryRepository(dir),
    orders: localOrdersRepository(dir),
  };
}

export async function readOrdersWorkspace() {
  const { catalogue: catRepo, inventory: invRepo, orders: ordRepo } = adminOrdersRepository('orders:read');
  const [catalogue, assets, orders] = await Promise.all([catRepo.read(), localAssets(), ordRepo.read()]);
  const inventory = await invRepo.read(catalogue);
  return {
    catalogue,
    inventory,
    orders,
    assets,
    storefront: storefrontOrigin().replace(/\/$/, ''),
  };
}
