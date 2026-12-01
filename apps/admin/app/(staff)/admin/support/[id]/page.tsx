import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SupportTicketDetailView } from '../../../../../components/customers/SupportView';
import { readCustomersWorkspace } from '../../../../../lib/customers/server';

export const metadata: Metadata = { title: 'Support ticket' };

export default async function SupportTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { customers, orders } = await readCustomersWorkspace();
  if (!customers.tickets.some(t => t.id === id)) notFound();
  return <SupportTicketDetailView ticketId={id} initialCustomers={customers} initialOrders={orders} />;
}
