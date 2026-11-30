import type { Metadata } from 'next';
import { IntegrationsWorkspaceView } from '../../../../../components/settings/SystemAndSecuritySettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Integrations' };

export default async function IntegrationsSettingsPage() {
  const { settings } = await readFullSettingsBundle();
  return <IntegrationsWorkspaceView initialSettings={settings} />;
}
