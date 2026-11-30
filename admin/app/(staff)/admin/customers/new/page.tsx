import type { Metadata } from 'next';
import { CustomerForm } from '../../../../../components/customers/CustomerProfileAndForm';
import { readCustomersWorkspace } from '../../../../../lib/customers/server';

export const metadata: Metadata = { title: 'Create customer' };

export default async function NewCustomerPage() {
  const { customers, catalogue } = await readCustomersWorkspace();
  return <CustomerForm initialCustomers={customers} catalogue={catalogue} />;
}
