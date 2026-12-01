import type { Metadata } from 'next';
import '../checkout/checkout.css';
import '../(auth)/auth.css';
import '../(orders)/post-checkout.css';
import './account.css';

export const metadata: Metadata = { title: 'My Account | JerseyTZ', robots: { index: false, follow: false } };

export default function AccountRouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
