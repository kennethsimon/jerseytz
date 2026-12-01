import type { Metadata } from 'next';
import { AuthScreen } from '../../../components/auth/AuthScreen';
import { safeReturnPath } from '../../../lib/auth/routes';
import { readVerificationChallenge } from '../../../lib/auth/service';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Verify Your Account | JerseyTZ' };

export default async function VerifyPage({ searchParams }: PageProps<'/verify'>) {
  const [params, challenge] = await Promise.all([searchParams, readVerificationChallenge()]);
  return <AuthScreen route="verify" returnTo={safeReturnPath(params.returnTo)} challenge={challenge ? {
    maskedDestination: challenge.maskedDestination,
    changeDetails: challenge.purpose === 'recovery' ? 'recovery' : 'register',
  } : undefined} />;
}
