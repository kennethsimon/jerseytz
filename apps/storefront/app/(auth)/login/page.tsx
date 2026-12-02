import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthScreen } from '../../../components/auth/AuthScreen';
import { safeReturnPath } from '../../../lib/auth/routes';
import { readCustomerSession } from '../../../lib/auth/service';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sign In | JerseyTZ' };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const [params, session] = await Promise.all([searchParams, readCustomerSession()]);
  const returnTo = safeReturnPath(params.returnTo);
  if (session) {
    redirect(returnTo ?? '/account');
  }
  const resetNotice =
    params.reset === '1'
      ? ({
          kind: 'info',
          message: 'Your password has been updated. Sign in with your new password.',
        } as const)
      : undefined;
  return <AuthScreen route="login" returnTo={returnTo} initialFeedback={resetNotice} />;
}
