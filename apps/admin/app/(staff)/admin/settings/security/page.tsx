import type { Metadata } from 'next';
import { SecuritySettingsView } from '../../../../../components/settings/SystemAndSecuritySettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Security Settings' };

export default async function SecuritySettingsPage() {
  const { settings } = await readFullSettingsBundle();
  return <SecuritySettingsView initialSettings={settings} />;
}
