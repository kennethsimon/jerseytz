import type { Metadata } from 'next';
import { PersonalizationQueue } from '../../../../components/orders/PersonalizationView';
import { readOrdersWorkspace } from '../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Personalization' };

export default async function PersonalizationPage() {
  const { orders, inventory, catalogue, assets } = await readOrdersWorkspace();
  return <PersonalizationQueue initialOrders={orders} initialInventory={inventory} initialCatalogue={catalogue} assets={assets} />;
}
