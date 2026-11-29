import type { Metadata } from 'next';
import { OrderConfirmation } from '../../../../../components/orders/OrderDetails';
import { Unavailable } from '../../../../../components/orders/Unavailable';
import { readProtectedOrder } from '../../../../../lib/orders/access';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Order Confirmation | JerseyTZ' };

export default async function ConfirmationPage({ params }: PageProps<'/order/confirmation/[reference]'>) {
  const { reference } = await params;
  const order = await readProtectedOrder(reference);
  if (!order) return <Unavailable type="order" />;

  return <div className="shell checkout-shell post-page">
    <OrderConfirmation order={order} trackingHref={`/track-order/${encodeURIComponent(order.reference)}`} />
  </div>;
}
