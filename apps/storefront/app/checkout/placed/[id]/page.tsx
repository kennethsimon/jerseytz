import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { catalogueApiBase } from '../../../../lib/local-catalogue';
import { formatPrice } from '../../../../lib/catalogue';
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
  const order = (await response.json()) as CommerceOrder;
  const pending = order.status === 'pending_payment';
  return (
    <div className="shell checkout-shell post-page">
      <section className="post-heading">
        <h1>{pending ? 'Order received' : 'Order status'}</h1>
        <dl className="post-facts">
          <dt>Reference</dt>
          <dd>{order.reference}</dd>
          <dt>Total</dt>
          <dd>{formatPrice(order.totalTzs)}</dd>
          <dt>Status</dt>
          <dd>{pending ? 'Payment pending' : order.status.replaceAll('_', ' ')}</dd>
        </dl>
        {pending && <p>Your jerseys are temporarily reserved while payment is pending.</p>}
        <Link
          className="checkout-link"
          href={'/track-order/' + encodeURIComponent(order.reference)}
        >
          Track order
        </Link>
        <Link className="shopping-primary" href="/shop">
          Continue shopping
        </Link>
      </section>
    </div>
  );
}
