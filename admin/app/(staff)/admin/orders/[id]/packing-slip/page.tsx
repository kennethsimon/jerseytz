import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintableOrderDocument } from '../../../../../../components/orders/OrderDetailView';
import { readOrdersWorkspace } from '../../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Packing slip' };

export default async function PackingSlipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { orders } = await readOrdersWorkspace();
  const order = orders.orders.find(o => o.id === id);
  if (!order) notFound();
  return <PrintableOrderDocument order={order} />;
}
