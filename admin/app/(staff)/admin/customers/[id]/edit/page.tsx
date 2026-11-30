import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CustomerForm } from '../../../../../../components/customers/CustomerProfileAndForm';
import { readCustomersWorkspace } from '../../../../../../lib/customers/server';

export const metadata: Metadata = { title: 'Edit customer' };

export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { customers, catalogue } = await readCustomersWorkspace();
  const existing = customers.customers.find(c => c.id === id);
  if (!existing) notFound();
  return <CustomerForm initialCustomers={customers} catalogue={catalogue} existing={existing} />;
}
