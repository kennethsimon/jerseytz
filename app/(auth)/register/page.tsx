import type { Metadata } from 'next';
import { AuthScreen } from '../../../components/auth/AuthScreen';
import { safeReturnPath } from '../../../lib/auth/routes';

export const metadata: Metadata = { title: 'Create Account | JerseyTZ' };

export default async function RegisterPage({ searchParams }: PageProps<'/register'>) {
  return <AuthScreen route="register" returnTo={safeReturnPath((await searchParams).returnTo)} />;
}
