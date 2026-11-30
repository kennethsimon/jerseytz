'use client';

import Link from 'next/link';
import { productSelection } from '../../lib/product-configuration';
import { formatPrice, products } from '../../lib/catalogue';
import type { Order, OrderItem, OrderPricing } from '../../lib/orders/model';
import { useStorefront } from '../layout/StorefrontContext';
import { Photo } from '../shared/Photo';

export function OrderSummary({ order, title = 'Order summary', totalLabel = 'Order total' }: {
  order: Order; title?: string; totalLabel?: string;
}) {
  const quantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
  return <section className="post-summary" aria-label={title}>
    <header><h2>{title}</h2><p>{quantity} {quantity === 1 ? 'item' : 'items'}</p></header>
    <OrderLines items={order.items} />
    <OrderPriceBreakdown pricing={order.pricing} totalLabel={totalLabel} />
  </section>;
}

export function OrderLines({ items, detailed = false }: { items: readonly OrderItem[]; detailed?: boolean }) {
  const { images } = useStorefront();
  return <ul className="checkout-lines">
      {items.map(({ id, product, configuration, quantity: count, total }) => {
        const current = detailed ? products.find(entry => entry.id === product.productId) : undefined;
        const selection = current && productSelection(current, configuration.editionId, configuration.size);
        const canBuy = selection?.variant?.id === configuration.variantId && selection.inventory !== 0 &&
          (current?.editions?.length ? !!selection.edition : configuration.editionId === 'standard');
        return <li className="checkout-line" key={id}>
        <div className="checkout-thumbnail">
          <div className="shopping-photo"><Photo src={product.image && images.has(product.image) ? product.image : undefined}
            alt="" fill sizes={detailed ? '76px' : '62px'} fallback="Photo unavailable" /></div>
          <span aria-label={`Quantity ${count}`}>{count}</span>
        </div>
        <div className="checkout-line-details">
          <strong>{product.name}</strong>
          <p>Size {configuration.size} · {configuration.edition}</p>
          {configuration.personalization && <p className="shopping-print">
            {configuration.personalization.name} · No. {configuration.personalization.number}
          </p>}
          {detailed && <p>{formatPrice(product.unitPrice)} per jersey
            {configuration.personalization && ` · +${formatPrice(configuration.personalization.fee)} printing`}
          </p>}
          {detailed && canBuy && current && <Link className="checkout-link" href={`/products/${current.slug}`}
            aria-label={`Buy ${product.name} again`}>Buy Again</Link>}
        </div>
        <strong className="checkout-line-price">{formatPrice(total)}</strong>
        </li>;
      })}
    </ul>;
}

export function OrderPriceBreakdown({ pricing, totalLabel = 'Order total' }: { pricing: OrderPricing; totalLabel?: string }) {
  return <dl className="checkout-totals">
      <div><dt>Merchandise subtotal</dt><dd>{formatPrice(pricing.merchandise)}</dd></div>
      {pricing.personalization > 0 && <div><dt>Personalization fees</dt><dd>{formatPrice(pricing.personalization)}</dd></div>}
      {pricing.discount > 0 && <div><dt>Discounts</dt><dd>−{formatPrice(pricing.discount)}</dd></div>}
      <div><dt>Delivery</dt><dd>{formatPrice(pricing.delivery)}</dd></div>
      <div className="checkout-estimate"><dt>{totalLabel}</dt><dd>{formatPrice(pricing.total)}</dd></div>
    </dl>;
}
