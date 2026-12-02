import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AdminLoginView } from '../../../../components/auth/AdminAuthScreens';
import { safeAdminReturnPath } from '../../../../lib/auth/routes';
import { readBackendStaffAuthStage } from '../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Staff Sign In' };

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const [params, stage] = await Promise.all([searchParams, readBackendStaffAuthStage()]);
  const returnTo = safeAdminReturnPath(params.returnTo);

  if (stage.stage === 'full') {
    redirect(returnTo);
  }
  if (stage.stage === 'mfa_enroll' || stage.stage === 'mfa_challenge') {
    redirect(
      returnTo !== '/admin' ? `/admin/mfa?returnTo=${encodeURIComponent(returnTo)}` : '/admin/mfa',
    );
  }

  return <AdminLoginView returnTo={returnTo} />;
}
