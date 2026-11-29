import type { Metadata } from 'next';
import Link from 'next/link';
import { ShoppingHeading } from '../../components/bag/ShoppingUI';

export const metadata: Metadata = { title: 'Checkout Preview | JerseyTZ', robots: { index: false } };

export default function CheckoutPage() {
  return <div className="shell shopping-page">
    <ShoppingHeading title="Checkout" />
    <section className="shopping-empty">
      <h2>Checkout is in development.</h2>
      <p>Online orders and payment are currently unavailable. Your jerseys are still in your bag.</p>
      <Link className="shopping-primary" href="/bag">Return to Bag</Link>
    </section>
  </div>;
}
