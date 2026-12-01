import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { OrderDetailView } from '../../../../../components/orders/OrderDetailView';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Order details' };

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { orders, inventory, catalogue, assets, storefront } = await readOrdersWorkspace();
  if (!orders.orders.some(o => o.id === id)) notFound();
  return <OrderDetailView orderId={id} initialOrders={orders} initialInventory={inventory} initialCatalogue={catalogue} assets={assets} storefront={storefront} />;
}
