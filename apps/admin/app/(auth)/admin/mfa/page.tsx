import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AdminMfaView } from '../../../../components/auth/AdminAuthScreens';
import { safeAdminReturnPath } from '../../../../lib/auth/routes';
import { readBackendStaffAuthStage } from '../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Two-Factor Verification' };

export default async function AdminMfaPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const [params, stage] = await Promise.all([searchParams, readBackendStaffAuthStage()]);
  const returnTo = safeAdminReturnPath(params.returnTo);

  if (stage.stage === 'unauthenticated') {
    redirect('/admin/login');
  }
  if (stage.stage === 'full') {
    redirect(returnTo);
  }

  return (
    <AdminMfaView
      mode={stage.stage}
      staffEmail={stage.preauthStaff.email}
      staffName={stage.preauthStaff.fullName}
      csrfToken={stage.csrfToken}
      returnTo={returnTo}
    />
  );
}
