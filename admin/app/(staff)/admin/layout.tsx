import { AdminShell } from '../../../components/AdminShell';
import { requireAdminPreview } from '../../../lib/access';

export const dynamic = 'force-dynamic';

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = requireAdminPreview('dashboard:read');
  const storefrontUrl = process.env.JERSEYTZ_STOREFRONT_URL || 'http://127.0.0.1:3000';
  return <AdminShell staff={staff} storefrontUrl={storefrontUrl}>{children}</AdminShell>;
}
