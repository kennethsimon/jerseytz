import type { Metadata } from 'next';
import { RoleEditorView } from '../../../../../../components/settings/StaffRolesActivityViews';
import { readFullSettingsBundle } from '../../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Create Custom Role' };

export default async function NewRolePage() {
  const { settings } = await readFullSettingsBundle();
  return <RoleEditorView initialSettings={settings} />;
}
