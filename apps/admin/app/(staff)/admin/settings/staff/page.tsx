import type { Metadata } from 'next';
import { StaffListView } from '../../../../../components/settings/StaffRolesActivityViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Staff' };

export default async function SettingsStaffPage() {
  const { settings, inventory } = await readFullSettingsBundle();
  return <StaffListView initialSettings={settings} locations={inventory.locations} />;
}
