import type { Metadata } from 'next';
import { PersonalizationSettingsView } from '../../../../../components/settings/BusinessAndCommerceSettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Personalization Settings' };

export default async function PersonalizationSettingsPage() {
  const { settings, inventory } = await readFullSettingsBundle();
  return <PersonalizationSettingsView initialSettings={settings} locations={inventory.locations} />;
}
