import type { Metadata } from 'next';
import { ReturnsListing } from '../../../../../components/orders/ReturnsView';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Returns' };

export default async function ReturnsPage() {
  const { orders, inventory, catalogue } = await readOrdersWorkspace();
  return <ReturnsListing initialOrders={orders} initialInventory={inventory} initialCatalogue={catalogue} />;
}
