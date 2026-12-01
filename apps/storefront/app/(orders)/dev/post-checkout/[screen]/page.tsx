import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { OrderConfirmation, OrderTracking } from '../../../../../components/orders/OrderDetails';
import { PreviewPaymentSelection } from '../../../../../components/orders/PaymentSelection';
import { PaymentStatus } from '../../../../../components/orders/PaymentStatus';
import { TrackingForm } from '../../../../../components/orders/TrackingForm';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Post-Checkout Development Preview | JerseyTZ' };

const path = (screen: string) => `/dev/post-checkout/${screen}`;
const menu = [
  ['payment', 'Payment'], ['initializing', 'Initializing'], ['authorization', 'Authorization'],
  ['processing', 'Processing'], ['verification', 'Verification'], ['confirmed', 'Payment confirmed'],
  ['failed', 'Declined'], ['funds', 'Insufficient funds'], ['provider', 'Provider unavailable'],
  ['expired', 'Expired'], ['cancelled', 'Cancelled'], ['unknown', 'Unknown'],
  ['confirmation', 'Order confirmation'], ['unpaid', 'Unpaid order'], ['track', 'Guest tracking'], ['tracking', 'Tracking details'],
] as const;

export default async function PostCheckoutPreview({ params }: PageProps<'/dev/post-checkout/[screen]'>) {
  if (process.env.NODE_ENV !== 'development') notFound();
  const { screen } = await params;
  if (!menu.some(([value]) => value === screen)) notFound();

  const { confirmedOrder, unpaidOrder, trackedOrder, paymentSamples, sampleAttempt, sampleMethods } = await import('../fixtures');
  let content: React.ReactNode;
  if (screen === 'payment') {
    content = <><div className="post-heading"><h1>Payment</h1><p>Review your details and choose how to pay.</p></div>
      <PreviewPaymentSelection order={unpaidOrder} methods={sampleMethods} contactPhone="0700 000 000" authorizationHref={path('authorization')} /></>;
  } else if (screen === 'confirmation' || screen === 'unpaid') {
    content = <OrderConfirmation order={screen === 'confirmation' ? confirmedOrder : unpaidOrder} trackingHref={path('tracking')} />;
  } else if (screen === 'track') {
    content = <TrackingForm exampleHref={path('tracking')} />;
  } else if (screen === 'tracking') {
    content = <OrderTracking order={trackedOrder} />;
  } else {
    content = <PaymentStatus attempt={sampleAttempt(paymentSamples[screen as keyof typeof paymentSamples])} links={{
      payment: path('payment'),
      verify: path('verification'),
      confirmation: path('confirmation'),
    }} />;
  }

  return <div className="shell checkout-shell post-page">
    <div className="post-preview"><p><strong>Development preview</strong><span>Sample data · No orders or payments are submitted.</span></p>
      <details><summary>Preview screens</summary>
        <nav aria-label="Preview screens">{menu.map(([value, label]) => <Link key={value} href={path(value)}
          aria-current={value === screen ? 'page' : undefined}>{label}</Link>)}</nav>
      </details>
    </div>
    {content}
  </div>;
}
