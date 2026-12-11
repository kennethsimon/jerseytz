'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { ChevronDown, ShoppingBag } from 'lucide-react';
import { bagItemKey, bagProduct, lineTotal, type BagItem, type orderTotals } from '../../lib/bag';
import { formatPrice } from '../../lib/catalogue';
import type { DeliveryQuote } from '../../lib/checkout/model';
import { BagPhoto, PrintDetails } from '../bag/ShoppingUI';

export function OrderSummary({ items, totals, delivery, quoted = false, updating }: {
  items: readonly BagItem[]; totals: ReturnType<typeof orderTotals>; delivery: DeliveryQuote; quoted?: boolean; updating?: string;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 820px)');
    function adapt() { if (details.current) details.current.open = !media.matches; }
    adapt();
    media.addEventListener('change', adapt);
    return () => media.removeEventListener('change', adapt);
  }, []);

  return <aside className="checkout-order" aria-label="Order summary">
    <details ref={details} open>
      <summary>
        <span><ShoppingBag size={17} aria-hidden="true" /> Order summary <ChevronDown size={15} aria-hidden="true" /></span>
        <strong className="checkout-mobile-estimate"><small>{quoted ? 'Quoted total' : 'Estimated total'}</small>{formatPrice(totals.total)}</strong>
      </summary>
      {updating && <p className="checkout-estimate-note" role="status">{updating}</p>}
      <div className="checkout-order-content" aria-busy={!!updating}>
        <div className="checkout-order-heading">
          <div><h2>Order summary</h2><p>{totals.quantity} {totals.quantity === 1 ? 'item' : 'items'}</p></div>
          <Link className="checkout-link" href="/bag">Edit Bag</Link>
        </div>
        <ul className="checkout-lines">
          {items.map(item => <li className="checkout-line" key={bagItemKey(item)}>
            <div className="checkout-thumbnail">
              <BagPhoto item={item} />
              <span aria-label={`Quantity ${item.quantity}`}>{item.quantity}</span>
            </div>
            <div className="checkout-line-details">
              <strong>{item.name}</strong>
              <p>Size {item.size}{bagProduct(item)?.editions?.length ? ` · ${item.edition}` : ''}</p>
              <PrintDetails item={item} />
            </div>
            <strong className="checkout-line-price">{formatPrice(lineTotal(item))}</strong>
          </li>)}
        </ul>
        <dl className="checkout-totals">
          <div><dt>Merchandise subtotal</dt><dd>{formatPrice(totals.merchandise)}</dd></div>
          {totals.personalization > 0 && <div><dt>Personalization fees</dt><dd>{formatPrice(totals.personalization)}</dd></div>}
          {totals.discount > 0 && <div><dt>Discounts</dt><dd>−{formatPrice(totals.discount)}</dd></div>}
          <div><dt>Delivery</dt><dd>{delivery.status === 'quoted' ? formatPrice(delivery.amount) : delivery.status === 'unsupported' ? 'Unavailable' : 'Pending'}</dd></div>
          <div className="checkout-estimate"><dt>{quoted ? 'Quoted total' : 'Estimated total'}</dt><dd>{formatPrice(totals.total)}</dd></div>
        </dl>
        {delivery.status !== 'quoted' && <p className="checkout-estimate-note">Delivery is excluded from this estimate.</p>}
      </div>
    </details>
  </aside>;
}
