import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CustomerDetailView } from '../../../../../components/customers/CustomerProfileAndForm';
import { readCustomersWorkspace } from '../../../../../lib/customers/server';

export const metadata: Metadata = { title: 'Customer details' };

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { customers, orders, catalogue } = await readCustomersWorkspace();
  if (!customers.customers.some(c => c.id === id)) notFound();
  return <CustomerDetailView customerId={id} initialCustomers={customers} initialOrders={orders} catalogue={catalogue} />;
}
