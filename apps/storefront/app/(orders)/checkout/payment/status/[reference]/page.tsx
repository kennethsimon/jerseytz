import type { Metadata } from 'next';
import { PaymentStatus } from '../../../../../../components/orders/PaymentStatus';
import { Unavailable } from '../../../../../../components/orders/Unavailable';
import { readProtectedPayment } from '../../../../../../lib/orders/access';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Payment Status | JerseyTZ' };

export default async function PaymentStatusPage({ params }: PageProps<'/checkout/payment/status/[reference]'>) {
  const { reference } = await params;
  const attempt = await readProtectedPayment(reference);
  if (!attempt) return <Unavailable type="payment" />;

  return <div className="shell checkout-shell post-page"><PaymentStatus attempt={attempt} links={{
    payment: '/checkout/payment',
    verify: `/checkout/payment/status/${encodeURIComponent(reference)}`,
    confirmation: `/order/confirmation/${encodeURIComponent(attempt.orderReference)}`,
  }} /></div>;
}
