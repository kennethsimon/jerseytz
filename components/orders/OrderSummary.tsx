'use client';

import { formatPrice } from '../../lib/catalogue';
import type { Order } from '../../lib/orders/model';
import { useStorefront } from '../layout/StorefrontContext';
import { Photo } from '../shared/Photo';

export function OrderSummary({ order, title = 'Order summary', totalLabel = 'Order total' }: {
  order: Order; title?: string; totalLabel?: string;
}) {
  const { images } = useStorefront();
  const { pricing } = order;
  const quantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
  return <section className="post-summary" aria-label={title}>
    <header><h2>{title}</h2><p>{quantity} {quantity === 1 ? 'item' : 'items'}</p></header>
    <ul className="checkout-lines">
      {order.items.map(({ id, product, configuration, quantity: count, total }) => <li className="checkout-line" key={id}>
        <div className="checkout-thumbnail">
          <div className="shopping-photo"><Photo src={product.image && images.has(product.image) ? product.image : undefined}
            alt="" fill sizes="62px" fallback="Photo unavailable" /></div>
          <span aria-label={`Quantity ${count}`}>{count}</span>
        </div>
        <div className="checkout-line-details">
          <strong>{product.name}</strong>
          <p>Size {configuration.size} · {configuration.edition}</p>
          {configuration.personalization && <p className="shopping-print">
            {configuration.personalization.name} · No. {configuration.personalization.number}
          </p>}
        </div>
        <strong className="checkout-line-price">{formatPrice(total)}</strong>
      </li>)}
    </ul>
    <dl className="checkout-totals">
      <div><dt>Merchandise subtotal</dt><dd>{formatPrice(pricing.merchandise)}</dd></div>
      {pricing.personalization > 0 && <div><dt>Personalization fees</dt><dd>{formatPrice(pricing.personalization)}</dd></div>}
      {pricing.discount > 0 && <div><dt>Discounts</dt><dd>−{formatPrice(pricing.discount)}</dd></div>}
      <div><dt>Delivery</dt><dd>{formatPrice(pricing.delivery)}</dd></div>
      <div className="checkout-estimate"><dt>{totalLabel}</dt><dd>{formatPrice(pricing.total)}</dd></div>
    </dl>
  </section>;
}
