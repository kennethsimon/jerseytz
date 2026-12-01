import type { Metadata } from 'next';
import { RoleEditorView } from '../../../../../../components/settings/StaffRolesActivityViews';
import { readFullSettingsBundle } from '../../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Edit Role' };

export default async function RoleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, { settings }] = await Promise.all([params, readFullSettingsBundle()]);
  return <RoleEditorView initialSettings={settings} roleId={id} />;
}
