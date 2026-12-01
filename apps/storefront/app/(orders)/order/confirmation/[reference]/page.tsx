import type { Metadata } from 'next';
import { OrderConfirmation } from '../../../../../components/orders/OrderDetails';
import { Unavailable } from '../../../../../components/orders/Unavailable';
import { readProtectedOrder } from '../../../../../lib/orders/access';
import { readDevOrderByToken } from '../../../../../lib/orders/local-orders';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Order Confirmation | JerseyTZ' };

export default async function ConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { reference } = await params;
  const rawToken = (await searchParams).token;
  const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
  const order = (await readProtectedOrder(reference)) ?? (await readDevOrderByToken(reference, token));
  if (!order) return <Unavailable type="order" />;

  const trackingHref = `/track-order/${encodeURIComponent(order.reference)}${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  return <div className="shell checkout-shell post-page">
    {process.env.NODE_ENV === 'development' && !!token && <p className="post-muted" role="status">Development order confirmation preview (token-verified local record).</p>}
    <OrderConfirmation order={order} trackingHref={trackingHref} />
  </div>;
}
