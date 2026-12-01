import 'server-only';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';

export function AuthSuccessPreview({ reset }: { reset?: boolean }) {
  return <section className="auth-screen">
    <div className="auth-success-mark"><Check size={25} strokeWidth={1.7} aria-hidden="true" /></div>
    <header className="auth-intro">
      <p className="auth-kicker">Your JerseyTZ account</p>
      <h1>{reset ? 'Password updated.' : 'You’re signed in.'}</h1>
      <p>{reset ? 'Sample confirmation. No password was changed.' : 'Sample confirmation. No account session was created.'}</p>
    </header>
    <Link className="shopping-primary auth-submit" href={reset ? '/dev/auth/login' : '/shop'}>
      {reset ? 'Return to Sign In' : 'Continue Shopping'} <ArrowRight size={17} aria-hidden="true" />
    </Link>
  </section>;
}
