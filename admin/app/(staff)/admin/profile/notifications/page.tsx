import type { Metadata } from 'next';
import { AdminProfileWorkspace } from '../../../../../components/settings/StaffRolesActivityViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Personal Notification Subscriptions' };

export default async function AdminProfileNotificationsPage() {
  const { staffContext, settings, inventory } = await readFullSettingsBundle();
  return (
    <AdminProfileWorkspace
      initialSettings={settings}
      activeMember={staffContext.member}
      section="notifications"
      locations={inventory.locations}
    />
  );
}
