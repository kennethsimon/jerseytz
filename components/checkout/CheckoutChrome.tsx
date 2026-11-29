import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { Info } from '../layout/Header';

export function CheckoutHeader() {
  return <header className="checkout-header">
    <a className="skip-link" href="#main">Skip to content</a>
    <div className="shell checkout-shell">
      <Link className="wordmark" href="/" aria-label="JerseyTZ home">JERSEY<strong>TZ</strong><span>.</span></Link>
      <Link className="checkout-back" href="/bag"><ArrowLeft size={16} aria-hidden="true" /> Return to Bag</Link>
    </div>
  </header>;
}

export function CheckoutFooter({ onInfo }: { onInfo: (title: Info) => void }) {
  return <footer className="checkout-footer">
    <div className="shell checkout-shell">
      <small>© JerseyTZ</small>
      <nav aria-label="Checkout support">
        <button type="button" onClick={() => onInfo('Help Center')}>Help Center</button>
        <button type="button" onClick={() => onInfo('Contact')}>Contact</button>
        <a href="#checkout-privacy" onClick={() => {
          const privacy = document.getElementById('checkout-privacy');
          if (privacy instanceof HTMLDetailsElement) privacy.open = true;
        }}>Draft privacy</a>
      </nav>
    </div>
  </footer>;
}
