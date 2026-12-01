import type { Metadata } from 'next';
import { CustomersDirectory } from '../../../../components/customers/CustomersDirectory';
import { readCustomersWorkspace } from '../../../../lib/customers/server';

export const metadata: Metadata = { title: 'Customers' };

export default async function CustomersPage() {
  const { customers, orders } = await readCustomersWorkspace();
  return <CustomersDirectory initialCustomers={customers} initialOrders={orders} />;
}
