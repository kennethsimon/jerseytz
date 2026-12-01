import type { Metadata } from 'next';
import { AuthScreen } from '../../../components/auth/AuthScreen';
import { safeReturnPath } from '../../../lib/auth/routes';

export const metadata: Metadata = { title: 'Sign In | JerseyTZ' };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  return <AuthScreen route="login" returnTo={safeReturnPath((await searchParams).returnTo)} />;
}
