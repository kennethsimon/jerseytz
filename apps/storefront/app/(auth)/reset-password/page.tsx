import type { Metadata } from 'next';
import { AuthScreen } from '../../../components/auth/AuthScreen';
import { safeReturnPath } from '../../../lib/auth/routes';
import { readRecoverySession } from '../../../lib/auth/service';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Reset Password | JerseyTZ' };

export default async function ResetPasswordPage({ searchParams }: PageProps<'/reset-password'>) {
  const [params, recovery] = await Promise.all([searchParams, readRecoverySession()]);
  return <AuthScreen route="reset" returnTo={safeReturnPath(params.returnTo)} recoveryStatus={recovery.status} />;
}
