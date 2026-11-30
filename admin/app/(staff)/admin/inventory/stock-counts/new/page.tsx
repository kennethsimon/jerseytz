import type { Metadata } from 'next';
import { NewStockCountForm } from '../../../../../../components/inventory/StockCountsView';
import { readInventoryWorkspace } from '../../../../../../lib/inventory/server';

export const metadata: Metadata = { title: 'Create stock count' };

export default async function NewStockCountPage() {
  const { catalogue, inventory } = await readInventoryWorkspace();
  return <NewStockCountForm initialInventory={inventory} initialCatalogue={catalogue} />;
}
