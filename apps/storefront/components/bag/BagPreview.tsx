'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, X } from 'lucide-react';
import { bagItemKey, lineTotal, orderTotals } from '../../lib/bag';
import { formatPrice } from '../../lib/catalogue';
import { BagPhoto, PrintDetails } from './ShoppingUI';
import { useBag } from './BagProvider';

export function BagPreview() {
  const { items, confirmation, closeConfirmation } = useBag();
  const dialog = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();
  const origin = useRef(pathname);
  const totals = orderTotals(items);
  const addedKey = confirmation && bagItemKey(confirmation.item);
  const added = items.find(item => bagItemKey(item) === addedKey);
  const lines = added ? [added, ...items.filter(item => item !== added)] : items;

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!confirmation) {
      origin.current = pathname;
      return;
    }
    if (origin.current !== pathname) {
      node.close();
      return;
    }
    if (!node.open) node.showModal();
  }, [confirmation, pathname]);

  function dismiss() {
    dialog.current?.close();
  }

  return <dialog className="shopping-drawer" ref={dialog} aria-labelledby="bag-drawer-title" aria-describedby="bag-drawer-count"
    onClose={() => {
      if (origin.current === pathname && confirmation?.trigger.isConnected) confirmation.trigger.focus();
      closeConfirmation();
    }} onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
    {confirmation && <div className="shopping-drawer-frame">
      <header className="shopping-drawer-header">
        <div><h2 id="bag-drawer-title">Your Bag</h2><p id="bag-drawer-count">{totals.quantity} {totals.quantity === 1 ? 'item' : 'items'}</p></div>
        <button className="icon" type="button" aria-label="Close bag preview" onClick={dismiss}><X aria-hidden="true" /></button>
      </header>
      <p className="shopping-drawer-status" role="status">{confirmation.item.name} added to your bag.</p>
      <ul className="shopping-drawer-items">
        {lines.map(item => <li key={bagItemKey(item)}>
          <BagPhoto item={item} onNavigate={dismiss} />
          <div>
            <Link className="shopping-product-name" href={`/products/${item.slug}`} onNavigate={dismiss}>{item.name}</Link>
            <p>Size {item.size} · {item.edition}</p>
            <PrintDetails item={item} />
            <p>Quantity {item.quantity}</p>
            <strong>{formatPrice(lineTotal(item))}</strong>
          </div>
        </li>)}
      </ul>
      <div className="shopping-drawer-actions">
        <p><strong>Subtotal</strong><strong>{formatPrice(totals.subtotal)}</strong></p>
        <Link className="shopping-primary" href="/checkout" onNavigate={dismiss}>Checkout<ArrowRight size={16} aria-hidden="true" /></Link>
        <Link className="shopping-text" href="/bag" onNavigate={dismiss}>View Bag</Link>
        <button className="shopping-text" type="button" onClick={dismiss}>Continue Shopping</button>
      </div>
    </div>}
  </dialog>;
}
