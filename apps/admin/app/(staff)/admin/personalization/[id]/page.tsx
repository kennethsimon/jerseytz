import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PersonalizationDetailView } from '../../../../../components/orders/PersonalizationView';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Personalization job' };

export default async function PersonalizationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { orders, inventory, catalogue } = await readOrdersWorkspace();
  if (!orders.jobs.some(j => j.id === id)) notFound();
  return <PersonalizationDetailView jobId={id} initialOrders={orders} initialInventory={inventory} initialCatalogue={catalogue} />;
}
