import { cookies } from 'next/headers';
import { catalogueApiBase, usesCatalogueApi } from '../../../../lib/local-catalogue';
import { accountOrder } from '../../../../lib/account/service';
import type { CommerceOrder } from '../../../../lib/commerce-api';
import type { Metadata } from 'next';
import { OrderTracking } from '../../../../components/orders/OrderDetails';
import { Unavailable } from '../../../../components/orders/Unavailable';
import { readProtectedOrder } from '../../../../lib/orders/access';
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
    const cookie = (await cookies()).toString();
    const response = await fetch(
      catalogueApiBase() + '/api/v1/orders/tracking?' + new URLSearchParams({ reference }),
      {
        headers: { Cookie: cookie },
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      },
    ).catch(() => null);
    if (!response?.ok) return <Unavailable type="order" />;
    const order = accountOrder((await response.json()) as CommerceOrder);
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
