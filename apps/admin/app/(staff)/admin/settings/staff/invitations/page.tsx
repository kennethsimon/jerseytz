import type { Metadata } from 'next';
import { StaffInvitationsView } from '../../../../../../components/settings/StaffRolesActivityViews';
import { readFullSettingsBundle } from '../../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Staff Invitations' };

export default async function StaffInvitationsPage() {
  const { settings, inventory } = await readFullSettingsBundle();
  return <StaffInvitationsView initialSettings={settings} locations={inventory.locations} />;
}
