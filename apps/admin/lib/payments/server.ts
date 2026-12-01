import 'server-only';
import { requireAdminPreview } from '../access';
import { catalogueDirectory, localRepository } from '../catalogue/repository';
import { localOrdersRepository } from '../orders/repository';
import { localDeliveryRepository } from '../delivery/repository';
import { localPaymentsRepository } from './repository';

export function adminPaymentsRepository(permission: 'payments:read' | 'payments:write' = 'payments:read') {
  requireAdminPreview(permission);
  const dir = catalogueDirectory(process.cwd());
  return {
    catalogue: localRepository(dir),
    orders: localOrdersRepository(dir),
    payments: localPaymentsRepository(dir),
    delivery: localDeliveryRepository(dir),
  };
}

export async function readPaymentsWorkspace() {
  const { catalogue: catRepo, orders: ordRepo, payments: payRepo, delivery: delRepo } = adminPaymentsRepository('payments:read');
  const [catalogue, orders, payments, delivery] = await Promise.all([catRepo.read(), ordRepo.read(), payRepo.read(), delRepo.read()]);
  return { catalogue, orders, payments, delivery };
}
