import type { Metadata } from 'next';
import { RolesListView } from '../../../../../components/settings/StaffRolesActivityViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Roles' };

export default async function RolesPage() {
  const { settings } = await readFullSettingsBundle();
  return <RolesListView initialSettings={settings} />;
}
