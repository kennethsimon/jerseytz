import type { Metadata } from 'next';
import { OrderForm } from '../../../../../components/orders/OrderForm';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Create order' };

export default async function NewOrderPage() {
  const { orders, inventory, catalogue, assets } = await readOrdersWorkspace();
  return <OrderForm initialOrders={orders} initialInventory={inventory} initialCatalogue={catalogue} assets={assets} />;
}
