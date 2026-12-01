import type { Metadata } from 'next';
import { LocalizationSettingsView } from '../../../../../components/settings/BusinessAndCommerceSettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Currency & Timezone' };

export default async function CurrencySettingsPage() {
  const { settings } = await readFullSettingsBundle();
  return <LocalizationSettingsView initialSettings={settings} />;
}
