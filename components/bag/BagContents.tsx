'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { formatPrice } from '../../lib/catalogue';
import { bagItemKey, lineTotal, quantityTotal, subtotal, type BagItem } from '../../lib/bag';
import { Photo } from '../shared/Photo';
import { useStorefront } from '../layout/StorefrontContext';
import { useBag } from './BagProvider';

export function BagLine({ item }: { item: BagItem }) {
  const { images } = useStorefront();
  return (
    <div className="bag-line">
      <div className="bag-thumbnail">
        <Photo src={item.image && images.has(item.image) ? item.image : undefined} alt="" fill sizes="96px" />
      </div>
      <div className="bag-line-copy">
        <Link href={`/products/${item.slug}`}>{item.name}</Link>
        <p>Size {item.size} · {item.edition}</p>
        {item.personalization && <p>{item.personalization.name} · No. {item.personalization.number} · {formatPrice(item.personalization.fee)} per jersey</p>}
        <p>Quantity {item.quantity}</p>
        <strong>{formatPrice(lineTotal(item))}</strong>
      </div>
    </div>
  );
}

export function BagContents() {
  const { items, remove } = useBag();
  const quantity = quantityTotal(items);
  return (
    <>
      <p className="pdp-muted" aria-live="polite">{quantity} {quantity === 1 ? 'item' : 'items'} · Bag preview</p>
      {items.length ? (
        <div className="bag-layout">
          <ul className="bag-items">
            {items.map(item => {
              const key = bagItemKey(item);
              return <li key={key}><BagLine item={item} /><button type="button" className="pdp-underlined" aria-label={`Remove ${item.name}, size ${item.size}${item.personalization ? `, ${item.personalization.name} ${item.personalization.number}` : ''}`} onClick={() => remove(key)}>Remove</button></li>;
            })}
          </ul>
          <div className="bag-summary">
            <p><strong>Subtotal</strong><strong>{formatPrice(subtotal(items))}</strong></p>
            <p className="pdp-muted">Checkout is coming later. Delivery options and charges will be confirmed during checkout.</p>
            <Link className="pdp-primary" href="/shop">Continue Shopping <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
        </div>
      ) : <div className="bag-empty"><h2>Your bag is empty</h2><Link className="pdp-primary" href="/shop">Shop Jerseys <ArrowRight size={17} aria-hidden="true" /></Link></div>}
    </>
  );
}
