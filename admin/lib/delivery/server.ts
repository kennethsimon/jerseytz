import 'server-only';
import { requireAdminPreview } from '../access';
import { catalogueDirectory } from '../catalogue/repository';
import { localOrdersRepository } from '../orders/repository';
import { localDeliveryRepository } from './repository';

export function adminDeliveryRepository(permission: 'delivery:read' | 'delivery:write' = 'delivery:read') {
  requireAdminPreview(permission);
  const dir = catalogueDirectory(process.cwd());
  return {
    delivery: localDeliveryRepository(dir),
    orders: localOrdersRepository(dir),
  };
}

export async function readDeliveryWorkspace() {
  const { delivery: delRepo, orders: ordRepo } = adminDeliveryRepository('delivery:read');
  const [delivery, orders] = await Promise.all([delRepo.read(), ordRepo.read()]);
  return { delivery, orders };
}
