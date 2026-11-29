import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { Info } from '../layout/Header';

export function CheckoutHeader({ back = 'bag' }: { back?: 'bag' | 'checkout' | 'shop' }) {
  const links = { bag: ['/bag', 'Return to Bag'], checkout: ['/checkout', 'Return to Checkout'], shop: ['/shop', 'Continue Shopping'] };
  const [href, label] = links[back];
  return <header className="checkout-header">
    <a className="skip-link" href="#main">Skip to content</a>
    <div className="shell checkout-shell">
      <Link className="wordmark" href="/" aria-label="JerseyTZ home">JERSEY<strong>TZ</strong><span>.</span></Link>
      <Link className="checkout-back" href={href}><ArrowLeft size={16} aria-hidden="true" /> {label}</Link>
    </div>
  </header>;
}

export function CheckoutFooter({ onInfo, showPrivacy = true }: { onInfo: (title: Info) => void; showPrivacy?: boolean }) {
  return <footer className="checkout-footer">
    <div className="shell checkout-shell">
      <small>© JerseyTZ</small>
      <nav id="checkout-support" aria-label="Checkout support">
        <button type="button" onClick={() => onInfo('Help Center')}>Help Center</button>
        <button type="button" onClick={() => onInfo('Contact')}>Contact</button>
        {showPrivacy ? <a href="#checkout-privacy" onClick={() => {
          const privacy = document.getElementById('checkout-privacy');
          if (privacy instanceof HTMLDetailsElement) privacy.open = true;
        }}>Draft privacy</a> : <Link href="/track-order">Track an order</Link>}
      </nav>
    </div>
  </footer>;
}
