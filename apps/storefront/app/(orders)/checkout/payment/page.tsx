import Link from 'next/link';
import { usesCatalogueApi } from '../../../../lib/local-catalogue';
import type { Metadata } from 'next';
import { PaymentSelection } from '../../../../components/orders/PaymentSelection';
import { readLocalCheckoutConfiguration } from '../../../../lib/checkout/local-config';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Payment | JerseyTZ' };

export default async function PaymentPage() {
  if (usesCatalogueApi()) {
    return (
      <div className="shell checkout-shell post-page">
        <div className="post-heading"><h1>Review &amp; payment</h1></div>
        <section className="post-section">
          <h2>Get your delivery quote</h2>
          <p>Enter your contact and delivery details at checkout before reviewing your order. Online payment is currently unavailable.</p>
          <Link className="shopping-primary" href="/checkout">Return to checkout</Link>
        </section>
      </div>
    );
  }
  const configuration = await readLocalCheckoutConfiguration();
  return <PaymentSelection configuration={configuration} />;
}
