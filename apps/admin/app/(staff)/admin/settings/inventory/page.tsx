import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { InventorySettingsView } from '../../../../../components/inventory/LocationsAndSettings';
import { SettingsWorkspaceShell } from '../../../../../components/settings/SettingsShell';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Inventory Settings' };

export default async function SettingsInventoryPage() {
  const { catalogue, inventory } = await readFullSettingsBundle();
  if (!catalogue) notFound();
  return (
    <SettingsWorkspaceShell
      title="Inventory settings"
      description="Shared inventory tracking defaults, low-stock thresholds and out-of-stock storefront behaviour."
    >
      <InventorySettingsView initialInventory={inventory} initialCatalogue={catalogue} />
    </SettingsWorkspaceShell>
  );
}
