import type { Metadata } from 'next';
import { PermissionRegistryView } from '../../../../../components/settings/StaffRolesActivityViews';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Permission Registry' };

export default function PermissionsRegistryPage() {
  return <PermissionRegistryView />;
}
