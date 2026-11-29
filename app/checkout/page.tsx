import type { Metadata } from 'next';
import { Checkout } from '../../components/checkout/Checkout';
import './checkout.css';

export const metadata: Metadata = { title: 'Checkout | JerseyTZ', robots: { index: false } };

export default function CheckoutPage() {
  return <Checkout />;
}
