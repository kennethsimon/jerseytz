import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { catalogueApiBase } from '../../../../lib/local-catalogue';
import { accountOrder } from '../../../../lib/account/service';
import { OrderConfirmation } from '../../../../components/orders/OrderDetails';
import type { CommerceOrder } from '../../../../lib/commerce-api';
import '../../checkout.css';
import '../../../(orders)/post-checkout.css';

export const metadata = { title: 'Order confirmation | JerseyTZ', robots: { index: false } };

export default async function PlacedOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  const cookie = (await cookies()).toString();
  const response = await fetch(
    catalogueApiBase() + '/api/v1/orders/confirmation/' + encodeURIComponent(id),
    {
      headers: { Cookie: cookie },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    },
  );
  if ([401, 403, 404].includes(response.status)) notFound();
  if (!response.ok) throw new Error('Order confirmation is temporarily unavailable.');
  const order = accountOrder((await response.json()) as CommerceOrder);
  return (
    <div className="shell checkout-shell post-page">
      <OrderConfirmation order={order} trackingHref={'/track-order/' + encodeURIComponent(order.reference)} />
    </div>
  );
}
