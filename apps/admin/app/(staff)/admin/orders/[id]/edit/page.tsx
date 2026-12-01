import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { OrderForm } from '../../../../../../components/orders/OrderForm';
import { readOrdersWorkspace } from '../../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Edit order' };

export default async function EditOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { orders, inventory, catalogue, assets } = await readOrdersWorkspace();
  const draft = orders.drafts.find(d => d.id === id);
  if (draft) {
    return <OrderForm initialOrders={orders} initialInventory={inventory} initialCatalogue={catalogue} assets={assets} draft={draft} />;
  }
  const order = orders.orders.find(o => o.id === id);
  if (order) redirect(`/admin/orders/${order.id}`);
  notFound();
}
