import type { Metadata } from 'next';
import { AdminProfileWorkspace } from '../../../../../components/settings/StaffRolesActivityViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Active Sessions' };

export default async function AdminProfileSessionsPage() {
  const { staffContext, settings, inventory } = await readFullSettingsBundle();
  return (
    <AdminProfileWorkspace
      initialSettings={settings}
      activeMember={staffContext.member}
      section="sessions"
      locations={inventory.locations}
    />
  );
}
