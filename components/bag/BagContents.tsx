'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { formatPrice, type Product } from '../../lib/catalogue';
import { bagItemKey, bagProduct, lineTotal, orderTotals, variantCapacity, type BagItem } from '../../lib/bag';
import { useStorefront } from '../layout/StorefrontContext';
import { ProductGrid } from '../products/ProductGrid';
import { ConfigurationDrawer } from './ConfigurationDrawer';
import { BagPhoto, PrintDetails, QuantityControl, ShoppingEmpty } from './ShoppingUI';
import { useBag } from './BagProvider';

type Notice = { message: string; undo?: BagItem };

export function BagContents() {
  const { items, ready, unavailable, add, remove, setQuantity } = useBag();
  const { saveProduct, products } = useStorefront();
  const [editing, setEditing] = useState<{ line: BagItem; product: Product; trigger: HTMLElement }>();
  const [notice, setNotice] = useState<Notice>();
  const [announcement, setAnnouncement] = useState('');
  const totals = orderTotals(items);
  const inBag = new Set(items.map(item => item.productId));
  const recommendations = products.filter(product => product.featured && !inBag.has(product.id)).slice(0, 4);
  const overStock = items.some(item => item.inventory !== null && item.quantity > item.inventory);

  function focusTitle() {
    document.getElementById('shopping-title')?.focus({ preventScroll: true });
  }

  function removeLine(item: BagItem, moving = false) {
    if (moving && !saveProduct(item.productId)) {
      setNotice({ message: 'This jersey could not be saved.' });
      return;
    }
    const removed = remove(bagItemKey(item));
    if (!removed) return;
    focusTitle();
    const message = moving
      ? `${item.name} saved to your wishlist.${item.personalization ? ' Your printing choices are excluded.' : ''}`
      : `${item.name} removed from your bag.`;
    setNotice({ message, undo: moving ? undefined : removed });
  }

  return <>
    <p className="shopping-count" role="status">{ready ? `${totals.quantity} ${totals.quantity === 1 ? 'item' : 'items'}` : 'Loading your bag…'}</p>
    <p className="shopping-sr-only" role="status">{announcement}</p>
    {unavailable > 0 && <div className="shopping-notice" role="alert"><p>{unavailable} {unavailable === 1 ? 'item in your bag is' : 'items in your bag are'} no longer available and {unavailable === 1 ? 'was' : 'were'} removed.</p></div>}
    {overStock && <div className="shopping-notice" role="alert"><p>One or more items exceed currently available stock. Adjust quantities before checkout.</p></div>}
    {notice && <div className="shopping-notice">
      <p role="status">{notice.message}</p>
      {notice.undo && <button className="shopping-text" type="button" onClick={() => {
        const item = notice.undo;
        if (!item) return;
        focusTitle();
        setNotice(add(item) ? { message: `${item.name} restored to your bag.` }
          : { message: 'This item exceeds the available stock or purchase limit.', undo: item });
      }}>Undo</button>}
    </div>}
    {ready && !items.length && <ShoppingEmpty />}
    {items.length > 0 && <>
      <div className="shopping-bag-layout">
        <ul className="shopping-items">
          {items.map(item => {
            const key = bagItemKey(item);
            const product = bagProduct(item, products);
            const description = `${item.name}, size ${item.size}${item.personalization ? `, ${item.personalization.name} ${item.personalization.number}` : ''}`;
            return <li className="shopping-item" key={key}>
              <BagPhoto item={item} />
              <div className="shopping-item-info">
                <h2><Link href={`/products/${item.slug}`}>{item.name}</Link></h2>
                {product && <p>{product.season} · {product.variant}</p>}
                <p>Size {item.size}{product?.editions?.length ? ` · ${item.edition}` : ''}</p>
                <PrintDetails item={item} includeFee />
                <p className="shopping-unit">{formatPrice(item.unitPrice)} per jersey</p>
                <div className="shopping-item-controls">
                  <QuantityControl label={`Quantity for ${description}`} value={item.quantity} maximum={variantCapacity(items, item, key)}
                    onChange={quantity => {
                      if (setQuantity(key, quantity)) setAnnouncement(`${item.name} quantity updated to ${quantity}.`);
                      else setNotice({ message: 'This quantity exceeds the available stock or purchase limit.' });
                    }} />
                  <strong className="shopping-line-total">{formatPrice(lineTotal(item))}</strong>
                </div>
                <div className="shopping-item-actions">
                  {product && <button type="button" className="shopping-text" aria-label={`Edit ${description}`}
                    onClick={event => setEditing({ line: item, product, trigger: event.currentTarget })}>Edit</button>}
                  <button type="button" className="shopping-text" aria-label={`Remove ${description}`} onClick={() => removeLine(item)}>Remove</button>
                  <button type="button" className="shopping-text" aria-label={`Move ${description} to wishlist`} onClick={() => removeLine(item, true)}>Move to Wishlist</button>
                </div>
              </div>
            </li>;
          })}
        </ul>
        <aside className="shopping-summary" aria-labelledby="order-summary">
          <h2 id="order-summary">Order Summary</h2>
          <dl>
            <div><dt>Merchandise subtotal</dt><dd>{formatPrice(totals.merchandise)}</dd></div>
            {totals.personalization > 0 && <div><dt>Personalization fees</dt><dd>{formatPrice(totals.personalization)}</dd></div>}
            {totals.discount > 0 && <div><dt>Discounts</dt><dd>−{formatPrice(totals.discount)}</dd></div>}
            <div><dt>Delivery</dt><dd>{totals.delivery === undefined ? 'Calculated at checkout' : formatPrice(totals.delivery)}</dd></div>
            <div className="shopping-estimate"><dt>Estimated total</dt><dd>{formatPrice(totals.total)}</dd></div>
          </dl>
          {overStock
            ? <button type="button" className="shopping-primary" disabled>Adjust Quantities to Checkout</button>
            : <Link className="shopping-primary" href="/checkout">Proceed to Checkout<ArrowRight size={16} aria-hidden="true" /></Link>}
          <Link className="shopping-text" href="/shop">Continue Shopping</Link>
        </aside>
      </div>
      {!!recommendations.length && <section className="shopping-recommendations" aria-labelledby="bag-recommendations">
        <h2 id="bag-recommendations">You May Also Like</h2>
        <ProductGrid products={recommendations} />
      </section>}
      <div className="shopping-mobile-checkout">
        <p>Estimated total<strong>{formatPrice(totals.total)}</strong></p>
        <Link className="shopping-primary" href="/checkout">Proceed to Checkout</Link>
      </div>
    </>}
    {editing && <ConfigurationDrawer product={editing.product} line={editing.line} trigger={editing.trigger} onClose={() => {
      if (!editing.trigger.isConnected) focusTitle();
      setEditing(undefined);
    }} />}
  </>;
}
