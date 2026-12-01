import type { Metadata } from 'next';
import { LocationsView } from '../../../../../components/inventory/LocationsAndSettings';
import { readInventoryWorkspace } from '../../../../../lib/inventory/server';

export const metadata: Metadata = { title: 'Inventory locations' };

export default async function LocationsPage() {
  const { catalogue, inventory } = await readInventoryWorkspace();
  return <LocationsView initialInventory={inventory} initialCatalogue={catalogue} />;
}
