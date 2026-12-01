import type { Metadata } from 'next';
import { LowStockView } from '../../../../../components/inventory/LowStockView';
import { readInventoryWorkspace } from '../../../../../lib/inventory/server';

export const metadata: Metadata = { title: 'Low stock' };

export default async function LowStockPage() {
  const { catalogue, inventory, assets } = await readInventoryWorkspace();
  return <LowStockView initialInventory={inventory} initialCatalogue={catalogue} assets={assets} />;
}
