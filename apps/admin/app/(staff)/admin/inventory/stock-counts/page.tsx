import type { Metadata } from 'next';
import { StockCountsListing } from '../../../../../components/inventory/StockCountsView';
import { readInventoryWorkspace } from '../../../../../lib/inventory/server';

export const metadata: Metadata = { title: 'Stock counts' };

export default async function StockCountsPage() {
  const { catalogue, inventory } = await readInventoryWorkspace();
  return <StockCountsListing initialInventory={inventory} initialCatalogue={catalogue} />;
}
