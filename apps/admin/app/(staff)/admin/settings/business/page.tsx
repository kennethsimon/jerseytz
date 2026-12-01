import type { Metadata } from 'next';
import { BusinessInfoView } from '../../../../../components/settings/BusinessAndCommerceSettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Business Information' };

export default async function BusinessInfoPage() {
  const { settings } = await readFullSettingsBundle();
  return <BusinessInfoView initialSettings={settings} />;
}
