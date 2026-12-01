import type { Metadata } from 'next';
import { DraftOrdersListing } from '../../../../../components/orders/OrdersListing';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Draft orders' };

export default async function DraftOrdersPage() {
  const { orders, inventory, catalogue } = await readOrdersWorkspace();
  return <DraftOrdersListing initialOrders={orders} initialInventory={inventory} initialCatalogue={catalogue} />;
}
