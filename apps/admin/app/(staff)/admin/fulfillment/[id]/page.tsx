import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FulfillmentDetailView } from '../../../../../components/orders/FulfillmentView';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Fulfillment detail' };

export default async function FulfillmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { orders, inventory, catalogue, assets } = await readOrdersWorkspace();
  if (!orders.orders.some(o => o.id === id)) notFound();
  return <FulfillmentDetailView orderId={id} initialOrders={orders} initialInventory={inventory} initialCatalogue={catalogue} assets={assets} />;
}
