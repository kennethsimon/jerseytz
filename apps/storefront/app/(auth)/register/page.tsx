import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthScreen } from '../../../components/auth/AuthScreen';
import { safeReturnPath } from '../../../lib/auth/routes';
import { readPublicStorefrontCms } from '../../../lib/local-cms';

export const metadata: Metadata = { title: 'Create Account | JerseyTZ' };

export default async function RegisterPage({ searchParams }: PageProps<'/register'>) {
  const [cms, params] = await Promise.all([readPublicStorefrontCms(), searchParams]);
  if (cms?.storeConfig && !cms.storeConfig.customers.registrationEnabled) {
    return (
      <section className="shell" style={{ maxWidth: 460, margin: '64px auto', textAlign: 'center', display: 'grid', gap: 12 }}>
        <h1 style={{ fontSize: 26, fontWeight: 800 }}>Account registration is currently paused</h1>
        <p style={{ color: '#52525b', fontSize: 14 }}>
          New customer account sign-ups are temporarily unavailable. You can still browse jerseys{cms.storeConfig.customers.guestCheckoutEnabled ? ' and complete checkout as a guest' : ''}.
        </p>
        <div>
          <Link href="/shop" className="shopping-primary" style={{ display: 'inline-flex', padding: '10px 18px' }}>
            Continue to Shop
          </Link>
        </div>
      </section>
    );
  }
  return <AuthScreen route="register" returnTo={safeReturnPath(params.returnTo)} />;
}
