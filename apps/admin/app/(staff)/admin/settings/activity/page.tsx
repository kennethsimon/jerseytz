import type { Metadata } from 'next';
import { ActivityLogView } from '../../../../../components/settings/StaffRolesActivityViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Activity Logs' };

export default async function ActivityLogPage() {
  const { settings } = await readFullSettingsBundle();
  return <ActivityLogView initialSettings={settings} />;
}
