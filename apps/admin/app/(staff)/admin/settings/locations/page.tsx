import type { Metadata } from 'next';
import { BusinessLocationsView } from '../../../../../components/settings/BusinessAndCommerceSettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Locations Settings' };

export default async function SettingsLocationsPage() {
  const { settings, inventory } = await readFullSettingsBundle();
  return <BusinessLocationsView initialSettings={settings} initialInventory={inventory} />;
}
