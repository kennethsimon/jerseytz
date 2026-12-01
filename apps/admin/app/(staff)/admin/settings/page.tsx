import type { Metadata } from 'next';
import { SettingsOverviewHub } from '../../../../components/settings/SettingsShell';
import { readFullSettingsBundle } from '../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsOverviewPage() {
  const { settings, inventory } = await readFullSettingsBundle();
  return <SettingsOverviewHub settings={settings} locationsCount={inventory.locations.filter(l => l.active).length} />;
}
