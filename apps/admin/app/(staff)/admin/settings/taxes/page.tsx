import type { Metadata } from 'next';
import { TaxSettingsView } from '../../../../../components/settings/BusinessAndCommerceSettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Tax Settings' };

export default async function TaxSettingsPage() {
  const { settings } = await readFullSettingsBundle();
  return <TaxSettingsView initialSettings={settings} />;
}
