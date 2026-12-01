import type { Metadata } from 'next';
import { AdjustmentsListing } from '../../../../../components/inventory/AdjustmentsView';
import { readInventoryWorkspace } from '../../../../../lib/inventory/server';

export const metadata: Metadata = { title: 'Stock adjustments' };

export default async function AdjustmentsPage() {
  const { catalogue, inventory } = await readInventoryWorkspace();
  return <AdjustmentsListing initialInventory={inventory} initialCatalogue={catalogue} />;
}
