import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NewSupportTicketForm } from '../../../../../components/customers/SupportView';
import { readCustomersWorkspace } from '../../../../../lib/customers/server';

export const metadata: Metadata = { title: 'Create support ticket' };

export default async function NewSupportTicketPage() {
  const { customers, orders } = await readCustomersWorkspace();
  return <Suspense fallback={<section className="admin-panel admin-empty" role="status"><h1>Create support ticket</h1><p>Loading…</p></section>}>
    <NewSupportTicketForm initialCustomers={customers} initialOrders={orders} />
  </Suspense>;
}
