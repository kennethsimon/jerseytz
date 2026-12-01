import type { Metadata } from 'next';
import { InviteStaffView } from '../../../../../../components/settings/StaffRolesActivityViews';
import { readFullSettingsBundle } from '../../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Invite Staff Member' };

export default async function InviteStaffPage() {
  const { settings, inventory } = await readFullSettingsBundle();
  return <InviteStaffView initialSettings={settings} locations={inventory.locations} />;
}
