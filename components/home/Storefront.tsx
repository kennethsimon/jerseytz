'use client';

import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { defaultLocale, locales, products } from '../../lib/catalogue';
import { Footer } from '../layout/Footer';
import { Header, type Info, type Panel } from '../layout/Header';
import { ProductGrid, ProductSection } from '../products/ProductGrid';
import { BrandShowcase, CollectionGrid, HeroCampaign, PromotionalBanner } from './Campaigns';

const wishlistKey = 'jerseytz-wishlist';
const nationalProducts = products.filter(product => product.group === 'national');
const clubProducts = products.filter(product => product.group === 'club');

const messages: Record<Info, string> = {
  'Our Story': 'JerseyTZ brings club and national team football style together for supporters in Tanzania.',
  'Help Center': 'Browse the catalogue, search by team or save jerseys to your wishlist. Orders and delivery are coming in a future release.',
  Contact: 'JerseyTZ contact details will be published when customer service opens.',
  'Shopping Bag': 'Your bag is empty. Ordering is coming in a future release.',
  'Customer Account': 'Customer accounts are coming in a future release. Your wishlist is saved on this device.',
  Language: `${locales[defaultLocale].label} is selected. ${locales.sw.label} is coming in a future release.`,
  'Payment Information': 'Catalogue prices are shown in Tanzanian shillings (TZS). Payment options will be published when ordering opens.',
  'Social Media': 'Official JerseyTZ social accounts will be listed here when available.',
};

export function Storefront({ images }: { images: string[] }) {
  const [panel, setPanel] = useState<Panel>(null);
  const [query, setQuery] = useState('');
  const [saved, setSaved] = useState<string[]>([]);
  const [wishlistLoaded, setWishlistLoaded] = useState(false);
  const [info, setInfo] = useState<Info>('Our Story');
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLHeadingElement>(null);
  const imageSet = new Set(images);

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(wishlistKey) ?? '[]');
      if (Array.isArray(stored)) {
        setSaved(products.filter(({ id, name }) => stored.includes(id) || stored.includes(name) || (id === 'barcelona' && stored.includes('Barcelona'))).map(({ id }) => id));
      }
    } catch { /* The catalogue stays usable when storage is unavailable. */ }
    setWishlistLoaded(true);
  }, []);

  useEffect(() => {
    if (!wishlistLoaded) return;
    try { localStorage.setItem(wishlistKey, JSON.stringify(saved)); } catch { /* The wishlist remains available for this session. */ }
  }, [saved, wishlistLoaded]);

  useEffect(() => {
    if (panel === 'search') search.current?.focus();
    if (panel === 'wishlist') results.current?.focus();
  }, [panel]);

  function openPanel(next: Panel, nextQuery = '', fromPage = false) {
    setQuery(nextQuery);
    setPanel(next);
    if (fromPage) window.scrollTo(0, 0);
    if (next === 'search' && panel === 'search') search.current?.focus();
  }

  function openInfo(title: Info) {
    setInfo(title);
    dialog.current?.showModal();
  }

  function toggleSaved(id: string) {
    setSaved(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }

  const needle = query.trim().toLocaleLowerCase();
  const filtered = products.filter(product => panel === 'wishlist'
    ? saved.includes(product.id)
    : [product.name, product.season, product.variant, product.brand, product.group === 'national' ? 'national team country' : 'club'].join(' ').toLocaleLowerCase().includes(needle));
  const grid = { images: imageSet, saved, onToggle: toggleSaved };

  return (
    <>
      <Header panel={panel} count={saved.length} onPanel={next => openPanel(next)} onInfo={openInfo} />
      <main id="main">
        {panel ? (
          <section className="shell section results" aria-labelledby="results-title" onKeyDown={event => {
            if (event.key === 'Escape') {
              openPanel(null);
              document.querySelector<HTMLButtonElement>(panel === 'search' ? 'button[aria-label="Search"]' : 'button[aria-pressed="true"][aria-label^="Wishlist"]')?.focus();
            }
          }}>
            <div className="section-heading">
              <h1 id="results-title" tabIndex={-1} ref={results}>{panel === 'wishlist' ? 'Your Wishlist' : 'Search Jerseys'}</h1>
              <button className="icon" aria-label={panel === 'wishlist' ? 'Close wishlist' : 'Close search'} onClick={() => openPanel(null)}><X /></button>
            </div>
            {panel === 'search' && (
              <div className="search-box"><Search size={20} /><input ref={search} type="search" aria-label="Search jerseys, clubs or countries" placeholder="Search jerseys, clubs or countries" value={query} onChange={event => setQuery(event.target.value)} /></div>
            )}
            <p className="result-count" role="status">{filtered.length ? `${filtered.length} ${filtered.length === 1 ? 'jersey' : 'jerseys'}` : panel === 'wishlist' ? 'Your wishlist is empty.' : 'No jerseys found.'}</p>
            <ProductGrid {...grid} products={filtered} />
          </section>
        ) : (
          <>
            <HeroCampaign images={imageSet} />
            <p className="shell catalogue-note">Storefront preview · Sample prices in TZS</p>
            <ProductSection {...grid} id="national" title="National Team Collection" href="#clubs" linkText="Club jerseys" products={nationalProducts} />
            <ProductSection {...grid} id="clubs" title="Most Popular Jerseys" href="#collections" linkText="View collections" products={clubProducts} />
            <CollectionGrid images={imageSet} />
            <BrandShowcase images={imageSet} onBrowse={brand => openPanel('search', brand, true)} />
            <PromotionalBanner images={imageSet} />
          </>
        )}
      </main>
      <Footer onInfo={openInfo} onShop={() => openPanel(null)} onWishlist={() => openPanel('wishlist', '', true)} />
      <dialog className="info-dialog" ref={dialog} aria-labelledby="info-title" onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <div className="drawer-heading"><h2 id="info-title">{info}</h2><button className="icon" aria-label="Close details" onClick={() => dialog.current?.close()}><X /></button></div>
        <p>{messages[info]}</p>
      </dialog>
    </>
  );
}
