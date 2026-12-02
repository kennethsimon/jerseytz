import { usesCatalogueApi } from '../../../../lib/local-catalogue';
import type { Metadata } from 'next';
import { OrderTracking } from '../../../../components/orders/OrderDetails';
import { Unavailable } from '../../../../components/orders/Unavailable';
import { readLiveOrderByReference, readProtectedOrder } from '../../../../lib/orders/access';
import { readDevOrderByToken } from '../../../../lib/orders/local-orders';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Order Tracking | JerseyTZ' };

export default async function TrackingPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { reference } = await params;
  if (usesCatalogueApi()) {
    const order = await readLiveOrderByReference(reference);
    if (!order) return <Unavailable type="order" />;
    return (
      <div className="shell checkout-shell post-page">
        <OrderTracking order={order} />
      </div>
    );
  }
  const rawToken = (await searchParams).token;
  const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
  const order =
    (await readProtectedOrder(reference)) ?? (await readDevOrderByToken(reference, token));
  if (!order) return <Unavailable type="order" />;

  return (
    <div className="shell checkout-shell post-page">
      {process.env.NODE_ENV === 'development' && !!token && (
        <p className="post-muted" role="status">
          Development order tracking preview (token-verified local record).
        </p>
      )}
      <OrderTracking order={order} />
    </div>
  );
}
