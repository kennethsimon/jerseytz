import { workspaceAvailability } from '../../../../components/WorkspaceAvailability';
import type { Metadata } from 'next';
import { CustomersDirectory } from '../../../../components/customers/CustomersDirectory';
import { readCustomersWorkspace } from '../../../../lib/customers/server';

export const metadata: Metadata = { title: 'Customers' };

export default async function CustomersPage() {
  const availability = await workspaceAvailability(
    '/admin/customers', 'Customers', 'The customer directory is awaiting a connection to the live customer database.',
  );
  if (availability) return availability;
  const { customers, orders } = await readCustomersWorkspace();
  return <CustomersDirectory initialCustomers={customers} initialOrders={orders} />;
}
