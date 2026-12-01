import type { Metadata } from 'next';
import { InventorySettingsView } from '../../../../../components/inventory/LocationsAndSettings';
import { readInventoryWorkspace } from '../../../../../lib/inventory/server';

export const metadata: Metadata = { title: 'Inventory settings' };

export default async function InventorySettingsPage() {
  const { catalogue, inventory } = await readInventoryWorkspace();
  return <InventorySettingsView initialInventory={inventory} initialCatalogue={catalogue} />;
}
