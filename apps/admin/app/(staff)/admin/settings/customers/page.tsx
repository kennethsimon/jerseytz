import type { Metadata } from 'next';
import { CustomerSettingsView } from '../../../../../components/settings/BusinessAndCommerceSettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Customer Account Settings' };

export default async function CustomerSettingsPage() {
  const { settings } = await readFullSettingsBundle();
  return <CustomerSettingsView initialSettings={settings} />;
}
