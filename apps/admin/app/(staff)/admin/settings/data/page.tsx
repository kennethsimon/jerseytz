import type { Metadata } from 'next';
import { DataManagementView } from '../../../../../components/settings/SystemAndSecuritySettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Data Management' };

export default async function DataManagementPage() {
  const { settings } = await readFullSettingsBundle();
  return <DataManagementView initialSettings={settings} />;
}
