import type { Metadata } from 'next';
import '../checkout/checkout.css';
import './post-checkout.css';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function OrdersLayout({ children }: { children: React.ReactNode }) {
  return children;
}
