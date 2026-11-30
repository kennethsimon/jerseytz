import 'server-only';
import { access } from 'node:fs/promises';
import { requireAdminPreview, type StaffSession } from './access';
import { catalogueDirectory, localRepository } from './catalogue/repository';
import type { Dashboard, Range } from './dashboard';
import { summarizeInventory } from './inventory/model';
import { localInventoryRepository } from './inventory/repository';
import { previewPhotoPath } from './preview-photos';

export interface DashboardService {
  readOverview(staff: StaffSession, range: Range): Promise<Dashboard | null>;
}

export async function readPreviewOverview(range: Range): Promise<Dashboard | null> {
  requireAdminPreview('dashboard:read');
  if (process.env.JERSEYTZ_ADMIN_FIXTURES === '0') return null;
  const { fixtureDashboard } = await import('./fixtures');
  const overview = fixtureDashboard(range);
  const products = await Promise.all(overview.products.map(async product => {
    try {
      await access(previewPhotoPath(product.id));
      return { ...product, image: `/admin/preview-photos/${product.id}` };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return product;
    }
  }));

  const dir = catalogueDirectory(process.cwd());
  const catalogue = await localRepository(dir).read();
  const invState = await localInventoryRepository(dir).read(catalogue);
  const shared = summarizeInventory(catalogue, invState);

  const inventory = shared.hasVerifiedStock
    ? {
        activeProducts: shared.activeProducts,
        availableUnits: shared.availableUnits,
        lowStock: shared.lowStockCount,
        outOfStock: shared.outOfStockCount,
        asOf: new Date().toISOString().slice(0, 10),
      }
    : overview.inventory;

  const attention = overview.attention.map(item => {
    if (item.id === 'low-stock') {
      return { ...item, count: inventory.lowStock, href: '/admin/inventory/low-stock' };
    }
    if (item.id === 'out-of-stock') {
      return { ...item, count: inventory.outOfStock, href: '/admin/inventory?tab=out-of-stock' };
    }
    return item;
  });

  return { ...overview, products, inventory, attention };
}
