'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, Tag, X } from 'lucide-react';
import { formatPrice, type Product } from '../../lib/catalogue';
import {
  bagItemKey,
  bagProduct,
  lineTotal,
  orderTotals,
  variantCapacity,
  type BagItem,
} from '../../lib/bag';
import { useStorefront } from '../layout/StorefrontContext';
import { ProductGrid } from '../products/ProductGrid';
import { BagSkeleton } from '../shared/Loading';
import { useDelayedPending } from '../shared/useDelayedPending';
import { ConfigurationDrawer } from './ConfigurationDrawer';
import { BagPhoto, PrintDetails, QuantityControl, ShoppingEmpty } from './ShoppingUI';
import { useBag } from './BagProvider';

type Notice = { message: string; undo?: BagItem };

export function BagContents() {
  const {
    items,
    ready,
    settleCommerce,
    commerceError,
    unavailable,
    discountCode,
    discountEval,
    discountPending,
    applyDiscountCode,
    removeDiscountCode,
    add,
    remove,
    setQuantity,
  } = useBag();
  const { saveProduct, products, liveCatalogue } = useStorefront();
  const showSkeleton = useDelayedPending(!ready);
  const [pendingLines, setPendingLines] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<{
    line: BagItem;
    product: Product;
    trigger: HTMLElement;
  }>();
  const [notice, setNotice] = useState<Notice>();
  const [announcement, setAnnouncement] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [promoFeedback, setPromoFeedback] = useState<{ text: string; error?: boolean } | null>(
    null,
  );

  const merchDiscount = discountEval?.merchandiseDiscount ?? 0;
  const totals = orderTotals(items, { discount: merchDiscount });
  const inBag = new Set(items.map(item => item.productId));
  const recommendations = products
    .filter(product => product.featured && !inBag.has(product.id))
    .slice(0, 4);
  const overStock = items.some(item => item.inventory !== null && item.quantity > item.inventory);

  function focusTitle() {
    document.getElementById('shopping-title')?.focus({ preventScroll: true });
  }

  async function confirmLine(key: string, label: string) {
    if (!liveCatalogue) return true;
    setPendingLines(previous => ({ ...previous, [key]: label }));
    try {
      return await settleCommerce();
    } finally {
      setPendingLines(previous => {
        const next = { ...previous };
        delete next[key];
        return next;
      });
    }
  }

  async function removeLine(item: BagItem, moving = false) {
    if (moving && !saveProduct(item.productId)) {
      setNotice({ message: 'This jersey could not be saved.' });
      return;
    }
    const key = bagItemKey(item);
    const removed = remove(key);
    if (!removed || !await confirmLine(key, 'Removing…')) return;
    focusTitle();
    const message = moving
      ? `${item.name} saved to your wishlist.${item.personalization ? ' Your printing choices are excluded.' : ''}`
      : `${item.name} removed from your bag.`;
    setNotice({ message, undo: moving ? undefined : removed });
  }

  async function handleApplyPromo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPromoFeedback(null);
    const res = await applyDiscountCode(codeInput);
    if (res.applied) {
      setCodeInput('');
      setPromoFeedback({ text: res.message });
    } else {
      setPromoFeedback({ text: res.message, error: true });
    }
  }

  return (
    <>
      <p className="shopping-count" role="status">
        {ready
          ? `${totals.quantity} ${totals.quantity === 1 ? 'item' : 'items'}`
          : 'Loading your bag…'}
      </p>
      <p className="shopping-sr-only" role="status">
        {announcement}
      </p>
      {commerceError && (
        <div className="shopping-notice" role="alert">
          <p>{commerceError}</p>
        </div>
      )}
      {!liveCatalogue && unavailable > 0 && (
        <div className="shopping-notice" role="alert">
          <p>
            {unavailable} {unavailable === 1 ? 'item in your bag is' : 'items in your bag are'} no
            longer available and {unavailable === 1 ? 'was' : 'were'} removed.
          </p>
        </div>
      )}
      {overStock && (
        <div className="shopping-notice" role="alert">
          <p>
            One or more items exceed currently available stock. Adjust quantities before checkout.
          </p>
        </div>
      )}
      {notice && (
        <div className="shopping-notice">
          <p role="status">{notice.message}</p>
          {notice.undo && (
            <button
              className="shopping-text"
              type="button"
              disabled={!!pendingLines[bagItemKey(notice.undo)]}
              onClick={async () => {
                const item = notice.undo;
                if (!item) return;
                if (!add(item)) {
                  setNotice({
                    message: 'This item exceeds the available stock or purchase limit.',
                    undo: item,
                  });
                  return;
                }
                if (await confirmLine(bagItemKey(item), 'Restoring…')) {
                  focusTitle();
                  setNotice({ message: `${item.name} restored to your bag.` });
                }
              }}
            >
              {pendingLines[bagItemKey(notice.undo)] ? 'Restoring…' : 'Undo'}
            </button>
          )}
        </div>
      )}
      {showSkeleton && <BagSkeleton />}
      {ready && !items.length && !commerceError && <ShoppingEmpty />}
      {items.length > 0 && (
        <>
          <div className="shopping-bag-layout">
            <ul className="shopping-items">
              {items.map(item => {
                const key = bagItemKey(item);
                const pending = pendingLines[key];
                const product = bagProduct(item, products);
                const description = `${item.name}, size ${item.size}${item.personalization ? `, ${item.personalization.name} ${item.personalization.number}` : ''}`;
                return (
                  <li className="shopping-item" key={key} aria-busy={!!pending}>
                    <BagPhoto item={item} />
                    <div className="shopping-item-info">
                      <h2>
                        <Link href={`/products/${item.slug}`}>{item.name}</Link>
                      </h2>
                      {product && (
                        <p>
                          {product.season} · {product.variant}
                        </p>
                      )}
                      <p>
                        Size {item.size}
                        {product?.editions?.length ? ` · ${item.edition}` : ''}
                      </p>
                      <PrintDetails item={item} includeFee />
                      <p className="shopping-unit">{formatPrice(item.unitPrice)} per jersey</p>
                      <div className="shopping-item-controls">
                        <QuantityControl
                          label={`Quantity for ${description}`}
                          value={item.quantity}
                          maximum={variantCapacity(items, item, key)}
                          disabled={!!pending}
                          onChange={async quantity => {
                            if (setQuantity(key, quantity)) {
                              if (await confirmLine(key, 'Updating quantity…'))
                                setAnnouncement(`${item.name} quantity updated to ${quantity}.`);
                            } else
                              setNotice({
                                message:
                                  'This quantity exceeds the available stock or purchase limit.',
                              });
                          }}
                        />
                        <strong className="shopping-line-total">
                          {formatPrice(lineTotal(item))}
                        </strong>
                      </div>
                      {pending && <p className="shopping-muted">{pending}</p>}
                      <div className="shopping-item-actions">
                        {product && (
                          <button
                            type="button"
                            className="shopping-text"
                            aria-label={`Edit ${description}`}
                            disabled={!!pending}
                            onClick={event =>
                              setEditing({ line: item, product, trigger: event.currentTarget })
                            }
                          >
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          className="shopping-text"
                          aria-label={`Remove ${description}`}
                            disabled={!!pending}
                          onClick={() => void removeLine(item)}
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          className="shopping-text"
                          aria-label={`Move to wishlist: ${description}`}
                            disabled={!!pending}
                          onClick={() => void removeLine(item, true)}
                        >
                          Move to Wishlist
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <aside className="shopping-summary" aria-labelledby="order-summary" aria-busy={Object.keys(pendingLines).length > 0}>
              <h2 id="order-summary">Order Summary</h2>
              <dl>
                <div>
                  <dt>Merchandise subtotal</dt>
                  <dd>{formatPrice(totals.merchandise)}</dd>
                </div>
                {totals.personalization > 0 && (
                  <div>
                    <dt>Personalization fees</dt>
                    <dd>{formatPrice(totals.personalization)}</dd>
                  </div>
                )}
                {totals.discount > 0 && (
                  <div>
                    <dt>Discounts</dt>
                    <dd>−{formatPrice(totals.discount)}</dd>
                  </div>
                )}
                <div>
                  <dt>Delivery</dt>
                  <dd>
                    {totals.delivery === undefined
                      ? 'Calculated at checkout'
                      : formatPrice(totals.delivery)}
                  </dd>
                </div>
                <div className="shopping-estimate">
                  <dt>Estimated total</dt>
                  <dd>{formatPrice(totals.total)}</dd>
                </div>
              </dl>

              {/* Storefront Discount Code & Automatic Promotion Breakdown */}
              <div
                style={{
                  borderTop: '1px solid var(--line, #e5e5e5)',
                  paddingTop: 14,
                  marginBottom: 14,
                  display: 'grid',
                  gap: 8,
                }}
              >
                {discountEval?.applied.map(ap => (
                  <div
                    key={ap.discountId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 10px',
                      background: '#fff',
                      border: '1px solid #d4d4d8',
                      fontSize: 12,
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Tag size={13} aria-hidden="true" />
                      <strong>{ap.code || ap.title}</strong>
                      <span style={{ color: '#52525b' }}>{ap.summary}</span>
                    </span>
                    {ap.method === 'code' && (
                      <button
                        type="button"
                        className="shopping-text"
                        aria-label={`Remove discount ${ap.code}`}
                        onClick={() => {
                          removeDiscountCode();
                          setPromoFeedback(null);
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {discountCode &&
                  discountEval?.rejected.map((rej, idx) => (
                    <p key={idx} role="alert" style={{ margin: 0, fontSize: 12, color: '#b91c1c' }}>
                      {rej.message}
                    </p>
                  ))}
                <form onSubmit={handleApplyPromo} style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="text"
                    value={codeInput}
                    onChange={e => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="Discount code"
                    aria-label="Discount code"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: '8px 10px',
                      border: '1px solid #d4d4d8',
                      background: '#fff',
                      fontSize: 13,
                    }}
                  />
                  <button
                    type="submit"
                    className="shopping-text"
                    disabled={discountPending || !codeInput.trim()}
                    style={{ border: '1px solid #111', padding: '0 12px', fontWeight: 700 }}
                  >
                    {discountPending ? '…' : 'Apply'}
                  </button>
                </form>
                {promoFeedback && (
                  <p
                    role={promoFeedback.error ? 'alert' : 'status'}
                    style={{
                      margin: 0,
                      fontSize: 12,
                      color: promoFeedback.error ? '#b91c1c' : '#15803d',
                    }}
                  >
                    {promoFeedback.text}
                  </p>
                )}
              </div>

              {overStock ? (
                <button type="button" className="shopping-primary" disabled>
                  Adjust Quantities to Checkout
                </button>
              ) : (
                <Link className="shopping-primary" href="/checkout">
                  Proceed to Checkout
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              )}
              <Link className="shopping-text" href="/shop">
                Continue Shopping
              </Link>
            </aside>
          </div>
          {!!recommendations.length && (
            <section className="shopping-recommendations" aria-labelledby="bag-recommendations">
              <h2 id="bag-recommendations">You May Also Like</h2>
              <ProductGrid products={recommendations} />
            </section>
          )}
          <div className="shopping-mobile-checkout">
            <p>
              Estimated total<strong>{formatPrice(totals.total)}</strong>
            </p>
            <Link className="shopping-primary" href="/checkout">
              Proceed to Checkout
            </Link>
          </div>
        </>
      )}
      {editing && (
        <ConfigurationDrawer
          product={editing.product}
          line={editing.line}
          trigger={editing.trigger}
          onClose={() => {
            if (!editing.trigger.isConnected) focusTitle();
            setEditing(undefined);
          }}
        />
      )}
    </>
  );
}
