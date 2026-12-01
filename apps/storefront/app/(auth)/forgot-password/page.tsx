import type { Metadata } from 'next';
import { AuthScreen } from '../../../components/auth/AuthScreen';
import { safeReturnPath } from '../../../lib/auth/routes';

export const metadata: Metadata = { title: 'Account Recovery | JerseyTZ' };

export default async function ForgotPasswordPage({ searchParams }: PageProps<'/forgot-password'>) {
  return <AuthScreen route="recovery" returnTo={safeReturnPath((await searchParams).returnTo)} />;
}
