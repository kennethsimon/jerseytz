import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { Info } from '../layout/Header';

export function AuthHeader() {
  return <header className="auth-header">
    <a className="skip-link" href="#main">Skip to content</a>
    <div className="shell auth-shell">
      <Link className="wordmark" href="/" aria-label="JerseyTZ home">JERSEY<strong>TZ</strong><span>.</span></Link>
      <Link className="auth-chrome-link" href="/shop">Continue Shopping <ArrowRight size={16} aria-hidden="true" /></Link>
    </div>
  </header>;
}

export function AuthFooter({ onInfo }: { onInfo: (title: Info) => void }) {
  return <footer className="auth-footer">
    <div className="shell auth-shell">
      <small>© JerseyTZ</small>
      <nav aria-label="Account support">
        <button type="button" onClick={() => onInfo('Help Center')}>Help Center</button>
        <button type="button" onClick={() => onInfo('Contact')}>Contact</button>
        <button type="button" onClick={() => onInfo('Account Policies')}>Privacy &amp; Terms</button>
      </nav>
    </div>
  </footer>;
}
