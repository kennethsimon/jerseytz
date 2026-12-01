import type { Metadata } from 'next';
import { FeatureManagementView } from '../../../../../components/settings/SystemAndSecuritySettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Feature Management' };

export default async function FeatureManagementPage() {
  const { settings } = await readFullSettingsBundle();
  return <FeatureManagementView initialSettings={settings} />;
}
