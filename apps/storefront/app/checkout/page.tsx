import type { Metadata } from 'next';
import { Checkout } from '../../components/checkout/Checkout';
import { readLocalCheckoutConfiguration } from '../../lib/checkout/local-config';
import { LiveCheckout } from '../../components/checkout/LiveCheckout';
import { usesCatalogueApi } from '../../lib/local-catalogue';
import './checkout.css';
import '../(orders)/post-checkout.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Checkout | JerseyTZ', robots: { index: false } };

export default async function CheckoutPage() {
  if (usesCatalogueApi()) return <LiveCheckout />;
  const configuration = await readLocalCheckoutConfiguration();
  return <Checkout configuration={configuration} />;
}
