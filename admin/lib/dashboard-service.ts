import 'server-only';
import { access } from 'node:fs/promises';
import { requireAdminPreview, type StaffSession } from './access';
import type { Dashboard, Range } from './dashboard';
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
  return { ...overview, products };
}
