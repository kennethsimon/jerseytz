import type { Metadata } from 'next';
import { StaffProfileView } from '../../../../../../components/settings/StaffRolesActivityViews';
import { readFullSettingsBundle } from '../../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Staff Profile' };

export default async function StaffMemberDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, { settings, inventory }] = await Promise.all([params, readFullSettingsBundle()]);
  return <StaffProfileView initialSettings={settings} staffId={id} locations={inventory.locations} />;
}
