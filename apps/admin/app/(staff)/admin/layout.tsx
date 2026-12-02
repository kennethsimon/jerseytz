import { AdminFeedback } from '../../../components/AdminFeedback';
import { AdminShell } from '../../../components/AdminShell';
import { readAdminShellContext } from '../../../lib/settings/server';

export const dynamic = 'force-dynamic';

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const { staffContext, notifications, storeDisplayName, adminBrandSubtitle } = await readAdminShellContext();
  const storefrontUrl = process.env.JERSEYTZ_STOREFRONT_URL || 'http://127.0.0.1:3000';
  return (
    <AdminShell
      staff={staffContext.access}
      previewStaffOptions={process.env.NODE_ENV === 'development' ? staffContext.allPreviewStaff : []}
      notifications={notifications}
      settingsRevision={staffContext.settings.revision}
      storeDisplayName={storeDisplayName}
      adminBrandSubtitle={adminBrandSubtitle}
      storefrontUrl={storefrontUrl}
    >
      {children}
      <AdminFeedback />
    </AdminShell>
  );
}
