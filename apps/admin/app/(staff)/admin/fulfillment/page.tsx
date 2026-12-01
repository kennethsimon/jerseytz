import type { Metadata } from 'next';
import { FulfillmentQueue } from '../../../../components/orders/FulfillmentView';
import { readOrdersWorkspace } from '../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Fulfillment' };

export default async function FulfillmentPage() {
  const { orders, inventory, catalogue } = await readOrdersWorkspace();
  return <FulfillmentQueue initialOrders={orders} initialInventory={inventory} initialCatalogue={catalogue} />;
}
