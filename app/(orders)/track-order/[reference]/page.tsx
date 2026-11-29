import type { Metadata } from 'next';
import { OrderTracking } from '../../../../components/orders/OrderDetails';
import { Unavailable } from '../../../../components/orders/Unavailable';
import { readProtectedOrder } from '../../../../lib/orders/access';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Order Tracking | JerseyTZ' };

export default async function TrackingPage({ params }: PageProps<'/track-order/[reference]'>) {
  const { reference } = await params;
  const order = await readProtectedOrder(reference);
  if (!order) return <Unavailable type="order" />;

  return <div className="shell checkout-shell post-page"><OrderTracking order={order} /></div>;
}
