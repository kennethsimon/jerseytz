'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { defaultLocale, locales, products } from '../../lib/catalogue';
import { matchingProducts } from '../../lib/shop';
import { ProductGrid } from '../products/ProductGrid';
import { Footer } from './Footer';
import { Header, type Info, type Panel } from './Header';
import { BagProvider, useBag } from '../bag/BagProvider';
import { quantityTotal } from '../../lib/bag';
import { StorefrontContext } from './StorefrontContext';

const wishlistKey = 'jerseytz-wishlist';
const messages: Record<Info, string> = {
  'Our Story': 'JerseyTZ brings club and national team football style together for supporters in Tanzania.',
  'Help Center': 'Browse the catalogue, search by team or save jerseys to your wishlist. Orders and delivery are coming in a future release.',
  Contact: 'JerseyTZ contact details will be published when customer service opens.',
  'Customer Account': 'Customer accounts are coming in a future release. Your wishlist is saved on this device.',
  Language: `${locales[defaultLocale].label} is selected. ${locales.sw.label} is coming in a future release.`,
  'Payment Information': 'Catalogue prices are shown in Tanzanian shillings (TZS). Payment options will be published when ordering opens.',
  'Social Media': 'Official JerseyTZ social accounts will be listed here when available.',
};

export function StorefrontShell({ images, children }: { images: string[]; children: React.ReactNode }) {
  return <BagProvider><StorefrontContent images={images}>{children}</StorefrontContent></BagProvider>;
}

function StorefrontContent({ images, children }: { images: string[]; children: React.ReactNode }) {
  const { items } = useBag();
  const pathname = usePathname();
  const router = useRouter();
  const [activePanel, setActivePanel] = useState<{ type: Panel; path: string } | null>(null);
  const panel = activePanel?.path === pathname ? activePanel.type : null;
  const [query, setQuery] = useState('');
  const [saved, setSaved] = useState<string[]>([]);
  const [wishlistLoaded, setWishlistLoaded] = useState(false);
  const [info, setInfo] = useState<Info>('Our Story');
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLHeadingElement>(null);
  const imageSet = useMemo(() => new Set(images), [images]);

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(wishlistKey) ?? '[]');
      if (Array.isArray(stored)) {
        setSaved(products.filter(({ id, name }) => stored.includes(id) || stored.includes(name) || (id === 'barcelona' && stored.includes('Barcelona'))).map(({ id }) => id));
      }
    } catch { /* The catalogue remains usable when storage is unavailable. */ }
    setWishlistLoaded(true);
  }, []);

  useEffect(() => {
    if (!wishlistLoaded) return;
    try { localStorage.setItem(wishlistKey, JSON.stringify(saved)); } catch { /* The wishlist remains available for this session. */ }
  }, [saved, wishlistLoaded]);

  useEffect(() => {
    if (activePanel && activePanel.path !== pathname) setActivePanel(null);
  }, [activePanel, pathname]);

  useEffect(() => {
    if (panel === 'search') search.current?.focus();
    if (panel === 'wishlist') results.current?.focus();
  }, [panel]);

  function openPanel(next: Panel, scroll = false) {
    setQuery('');
    setActivePanel(next ? { type: next, path: pathname } : null);
    if (scroll) window.scrollTo(0, 0);
  }

  function closePanel() {
    openPanel(null);
    document.querySelector<HTMLButtonElement>(panel === 'search' ? 'button[aria-label="Search"]' : 'button[aria-label^="Wishlist,"]')?.focus();
  }

  function openInfo(title: Info) {
    setInfo(title);
    dialog.current?.showModal();
  }

  function toggleSaved(id: string) {
    if (panel === 'wishlist' && saved.includes(id)) results.current?.focus();
    setSaved(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }

  const filtered = panel === 'wishlist' ? products.filter(product => saved.includes(product.id)) : matchingProducts(products, query);
  const shopSearch = query.trim() ? `/shop?${new URLSearchParams({ q: query.trim() })}` : '/shop';

  return (
    <StorefrontContext.Provider value={{ images: imageSet, saved, toggleSaved }}>
      <Header panel={panel} count={saved.length} bagCount={quantityTotal(items)} onBag={() => openPanel(null)} onPanel={openPanel} onInfo={openInfo} />
      <main id="main">
        {panel ? (
          <section className="shell section results" aria-labelledby="results-title" onKeyDown={event => {
            if (event.key === 'Escape') closePanel();
          }}>
            <div className="section-heading">
              <h1 id="results-title" tabIndex={-1} ref={results}>{panel === 'wishlist' ? 'Your Wishlist' : 'Search Jerseys'}</h1>
              <button className="icon" aria-label={panel === 'wishlist' ? 'Close wishlist' : 'Close search'} onClick={closePanel}><X /></button>
            </div>
            {panel === 'search' && (
              <form className="search-box" onSubmit={event => {
                event.preventDefault();
                openPanel(null);
                router.push(shopSearch);
              }}>
                <Search size={20} />
                <input ref={search} type="search" aria-label="Search jerseys, clubs or countries" placeholder="Search jerseys, clubs or countries" maxLength={120} value={query} onChange={event => setQuery(event.target.value)} />
                <button type="submit" className="text-link">Browse results <span aria-hidden="true">↗</span></button>
              </form>
            )}
            <p className="result-count" role="status">{filtered.length ? `${filtered.length} ${filtered.length === 1 ? 'jersey' : 'jerseys'}` : panel === 'wishlist' ? 'Your wishlist is empty.' : 'No jerseys found.'}</p>
            <ProductGrid products={filtered} onProductLink={() => openPanel(null)} />
            {panel === 'wishlist' && !filtered.length && <Link className="text-link" href="/shop" onClick={() => openPanel(null)}>Browse jerseys</Link>}
          </section>
        ) : children}
      </main>
      <Footer onInfo={openInfo} onShop={() => openPanel(null)} onWishlist={() => openPanel('wishlist', true)} />
      <dialog className="info-dialog" ref={dialog} aria-labelledby="info-title" onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <div className="drawer-heading"><h2 id="info-title">{info}</h2><button className="icon" aria-label="Close details" onClick={() => dialog.current?.close()}><X /></button></div>
        <p>{messages[info]}</p>
      </dialog>
    </StorefrontContext.Provider>
  );
}
