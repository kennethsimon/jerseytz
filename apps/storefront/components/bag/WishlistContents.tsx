'use client';

import { useState } from 'react';
import { type Product } from '../../lib/catalogue';
import { useStorefront } from '../layout/StorefrontContext';
import { ProductGrid } from '../products/ProductGrid';
import { ConfigurationDrawer } from './ConfigurationDrawer';
import { ShoppingEmpty } from './ShoppingUI';

export function WishlistContents() {
  const { products, saved, wishlistReady, toggleSaved } = useStorefront();
  const [configuring, setConfiguring] = useState<{ product: Product; trigger: HTMLElement }>();
  const jerseys = products.filter(product => saved.includes(product.id));

  return <>
    <p className="shopping-count" role={wishlistReady ? undefined : 'status'}>{wishlistReady ? `${jerseys.length} saved ${jerseys.length === 1 ? 'jersey' : 'jerseys'}` : 'Loading your wishlist…'}</p>
    {wishlistReady && !jerseys.length && <ShoppingEmpty wishlist />}
    {jerseys.length > 0 && <ProductGrid products={jerseys}
      sizes="(max-width: 700px) 46vw, (max-width: 1120px) 30vw, (max-width: 1500px) 23vw, 330px"
      onRemove={product => {
        document.getElementById('shopping-title')?.focus({ preventScroll: true });
        toggleSaved(product.id);
      }}
      renderAction={product => <button type="button" className="wishlist-add" aria-label={`Add ${product.name} to bag`}
        onClick={event => setConfiguring({ product, trigger: event.currentTarget })}>Add to Bag</button>} />}
    {configuring && <ConfigurationDrawer product={configuring.product} trigger={configuring.trigger} onClose={() => setConfiguring(undefined)} />}
  </>;
}
