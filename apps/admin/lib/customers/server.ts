import 'server-only';
import { requireAdminPreview } from '../access';
import { catalogueDirectory, localRepository } from '../catalogue/repository';
import { localOrdersRepository } from '../orders/repository';
import { localCustomersRepository } from './repository';

export function adminCustomersRepository(permission: 'customers:read' | 'customers:write' = 'customers:read') {
  requireAdminPreview(permission);
  const dir = catalogueDirectory(process.cwd());
  return {
    catalogue: localRepository(dir),
    orders: localOrdersRepository(dir),
    customers: localCustomersRepository(dir),
  };
}

export async function readCustomersWorkspace() {
  const { catalogue: catRepo, orders: ordRepo, customers: custRepo } = adminCustomersRepository('customers:read');
  const [catalogue, orders, customers] = await Promise.all([catRepo.read(), ordRepo.read(), custRepo.read()]);
  return { catalogue, orders, customers };
}
