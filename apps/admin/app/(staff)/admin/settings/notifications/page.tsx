import type { Metadata } from 'next';
import { NotificationSettingsView } from '../../../../../components/settings/SystemAndSecuritySettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Notification Settings' };

export default async function NotificationSettingsPage() {
  const { settings, notifications } = await readFullSettingsBundle();
  return <NotificationSettingsView initialSettings={settings} notifications={notifications} />;
}
