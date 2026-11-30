import type { Metadata } from 'next';
import { MaintenanceSettingsView } from '../../../../../components/settings/SystemAndSecuritySettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Maintenance & Availability' };

export default async function MaintenanceSettingsPage() {
  const { settings } = await readFullSettingsBundle();
  return <MaintenanceSettingsView initialSettings={settings} />;
}
