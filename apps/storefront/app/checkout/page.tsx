import type { Metadata } from 'next';
import { Checkout } from '../../components/checkout/Checkout';
import { readLocalCheckoutConfiguration } from '../../lib/checkout/local-config';
import './checkout.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Checkout | JerseyTZ', robots: { index: false } };

export default async function CheckoutPage() {
  const configuration = await readLocalCheckoutConfiguration();
  return <Checkout configuration={configuration} />;
}
