'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Package } from 'lucide-react';
import { formatPrice } from '../../lib/catalogue';
import { accountOrderHref } from '../../lib/account/routes';
import type { AccountOrder, AccountState } from '../../lib/account/model';
import { formatOrderDate, paymentStatusLabels, stageLabels } from '../../lib/orders/tracking';
import { useStorefront } from '../layout/StorefrontContext';
import { Photo } from '../shared/Photo';

const filters = {
  all: 'All orders', 'pending-payment': 'Pending payment', unfulfilled: 'Awaiting preparation',
  preparing: 'Processing', dispatched: 'Shipped', 'out-for-delivery': 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled',
} as const;
type OrderFilter = keyof typeof filters;

function group(order: AccountOrder): OrderFilter {
  if (order.status === 'cancelled' || order.status === 'pending-payment') return order.status;
  return order.fulfillment === 'ready' || order.fulfillment === 'personalizing' ? 'preparing'
    : order.fulfillment === 'returned' ? 'all' : order.fulfillment;
}

export function OrderRows({ orders, preview, filtered = false }: {
  orders: readonly AccountOrder[]; preview: boolean; filtered?: boolean;
}) {
  const { images } = useStorefront();

  if (!orders.length) return <div className="account-empty">
    <Package size={25} strokeWidth={1.55} aria-hidden="true" />
    <h3>{filtered ? 'No matching orders.' : 'No orders yet.'}</h3>
    <p>{filtered ? 'Choose another status to see more orders.' : 'Your next matchday starts here. Explore our latest football jerseys.'}</p>
    {!filtered && <Link className="shopping-primary" href="/shop">Explore Jerseys <ArrowRight size={16} aria-hidden="true" /></Link>}
  </div>;

  return <ul className="account-order-list">
    {orders.map(order => {
      const quantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
      return <li className="account-order" key={order.reference}>
        <header><div><h3>{order.reference}</h3><p><time dateTime={order.createdAt}>{formatOrderDate(order.createdAt)}</time> · {quantity} {quantity === 1 ? 'item' : 'items'}</p></div>
          <strong>{formatPrice(order.pricing.total)}</strong></header>
        <div className="account-order-product">
          <div className="account-thumbnails">{order.items.slice(0, 3).map(({ id, product }) => <div className="shopping-photo" key={id}>
            <Photo src={product.image && images.has(product.image) ? product.image : undefined} alt="" fill sizes="54px" fallback="No photo" />
          </div>)}</div>
          <p>{[...new Set(order.items.map(item => item.product.name))].join(', ')}</p>
        </div>
        <footer><p><span>Payment · {paymentStatusLabels[order.payment]}</span><span>Delivery · {order.status === 'cancelled' ? 'Cancelled' : stageLabels[order.fulfillment]}</span></p>
          <Link className="account-text" href={accountOrderHref(order.reference, preview)} aria-label={`View order ${order.reference}`}>View Order <ArrowRight size={14} aria-hidden="true" /></Link>
        </footer>
      </li>;
    })}
  </ul>;
}

export function AccountOrders({ orders, state, preview }: {
  orders: readonly AccountOrder[]; state: AccountState; preview: boolean;
}) {
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [recent, setRecent] = useState(true);
  const visible = orders.filter(order => filter === 'all' || group(order) === filter)
    .sort((left, right) => (Date.parse(right.createdAt) - Date.parse(left.createdAt)) * (recent ? 1 : -1));

  if (state === 'loading') return <div className="account-state" role="status" aria-busy="true">Loading orders…</div>;
  if (state === 'error') return <div className="account-state" role="alert">
    <h2>Your orders couldn’t load.</h2><p>Check your connection and try again.</p>
    <Link className="shopping-primary" href={preview ? '/dev/account/orders' : '/account/orders'}>Try Again</Link>
  </div>;

  return <section aria-label="Order history">
    <div className="account-order-tools">
      <p role="status">{visible.length} {visible.length === 1 ? 'order' : 'orders'}{filter !== 'all' && ` of ${orders.length}`}</p>
      {orders.length > 0 && <div>
        <label>Status<select value={filter} onChange={event => setFilter(event.target.value as OrderFilter)}>
          {Object.entries(filters).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        <label>Sort by<select value={recent ? 'recent' : 'oldest'} onChange={event => setRecent(event.target.value === 'recent')}>
          <option value="recent">Newest first</option><option value="oldest">Oldest first</option>
        </select></label>
      </div>}
    </div>
    <OrderRows orders={visible} preview={preview} filtered={filter !== 'all'} />
  </section>;
}
