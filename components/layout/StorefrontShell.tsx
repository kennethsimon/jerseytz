'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { defaultLocale, locales, products } from '../../lib/catalogue';
import { authRoutes } from '../../lib/auth/routes';
import { AuthFooter, AuthHeader } from '../auth/AuthChrome';
import { matchingProducts } from '../../lib/shop';
import { ProductGrid } from '../products/ProductGrid';
import { CheckoutFooter, CheckoutHeader } from '../checkout/CheckoutChrome';
import { Footer } from './Footer';
import { Header, type Info, type Panel } from './Header';
import { BagPreview } from '../bag/BagPreview';
import { BagProvider, useBag } from '../bag/BagProvider';
import { quantityTotal } from '../../lib/bag';
import { StorefrontContext } from './StorefrontContext';

const wishlistKey = 'jerseytz-wishlist';
const productIds = new Set(products.map(product => product.id));

function readWishlist(raw: string | null): string[] {
  try {
    const stored: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(stored)) return [];
    return products.filter(({ id, name }) => stored.includes(id) || stored.includes(name) ||
      (id === 'barcelona' && stored.includes('Barcelona'))).map(({ id }) => id);
  } catch {
    return [];
  }
}

const messages: Record<Info, string> = {
  'Our Story': 'JerseyTZ brings club and national team football style together for supporters in Tanzania.',
  'Help Center': 'Browse the catalogue, search by team or save jerseys to your wishlist. Orders and delivery are coming in a future release.',
  Contact: 'JerseyTZ contact details will be published when customer service opens.',
  'Account Policies': 'Account terms and the privacy policy will be published before customer accounts open.',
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
  const auth = Object.values(authRoutes).some(route => route === pathname) ||
    (process.env.NODE_ENV === 'development' && pathname.startsWith('/dev/auth/'));
  const checkout = pathname === '/checkout';
  const payment = pathname.startsWith('/checkout/payment');
  const orders = /^\/(?:track-order|order\/confirmation)(?:\/|$)/.test(pathname);
  const preview = process.env.NODE_ENV === 'development' && pathname.startsWith('/dev/post-checkout/');
  const minimalChrome = checkout || payment || orders || preview;
  const router = useRouter();
  const [activePanel, setActivePanel] = useState<{ type: Panel; path: string } | null>(null);
  const panel = activePanel?.path === pathname ? activePanel.type : null;
  const [query, setQuery] = useState('');
  const [saved, setSaved] = useState<string[]>([]);
  const latestSaved = useRef<string[] | null>(null);
  const [wishlistLoaded, setWishlistLoaded] = useState(false);
  const [info, setInfo] = useState<Info>('Our Story');
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const imageSet = useMemo(() => new Set(images), [images]);

  function currentSaved() {
    if (latestSaved.current) return latestSaved.current;
    try { latestSaved.current = readWishlist(localStorage.getItem(wishlistKey)); }
    catch { latestSaved.current = []; }
    return latestSaved.current;
  }

  useEffect(() => {
    setSaved(currentSaved());
    setWishlistLoaded(true);
    function sync(event: StorageEvent) {
      if (event.storageArea !== localStorage || (event.key !== wishlistKey && event.key !== null)) return;
      latestSaved.current = readWishlist(event.newValue);
      setSaved(latestSaved.current);
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function updateSaved(next: string[]) {
    latestSaved.current = next;
    setSaved(next);
    try { localStorage.setItem(wishlistKey, JSON.stringify(next)); } catch { /* Keep the in-session wishlist. */ }
  }

  function saveProduct(id: string) {
    if (!productIds.has(id)) return false;
    const previous = currentSaved();
    if (!previous.includes(id)) updateSaved([...previous, id]);
    return true;
  }

  useEffect(() => {
    if (activePanel && activePanel.path !== pathname) setActivePanel(null);
  }, [activePanel, pathname]);

  useEffect(() => {
    if (panel === 'search') search.current?.focus();
  }, [panel]);

  function openPanel(next: Panel) {
    setQuery('');
    setActivePanel(next ? { type: next, path: pathname } : null);
  }

  function closePanel() {
    openPanel(null);
    document.querySelector<HTMLButtonElement>('button[aria-label="Search"]')?.focus();
  }

  function openInfo(title: Info) {
    setInfo(title);
    dialog.current?.showModal();
  }

  function toggleSaved(id: string) {
    const previous = currentSaved();
    if (previous.includes(id)) updateSaved(previous.filter(item => item !== id));
    else saveProduct(id);
  }

  const filtered = panel === 'search' ? matchingProducts(products, query) : [];
  const shopSearch = query.trim() ? `/shop?${new URLSearchParams({ q: query.trim() })}` : '/shop';

  return (
    <StorefrontContext.Provider value={{ images: imageSet, saved, wishlistReady: wishlistLoaded, saveProduct, toggleSaved }}>
      {auth ? <AuthHeader /> : minimalChrome ? <CheckoutHeader back={checkout ? 'bag' : payment || preview ? 'checkout' : 'shop'} /> : <Header panel={panel} pathname={pathname} count={saved.length} bagCount={quantityTotal(items)} onBag={() => openPanel(null)} onPanel={openPanel} onInfo={openInfo} />}
      <main id="main">
        {panel ? (
          <section className="shell section results" aria-labelledby="results-title" onKeyDown={event => {
            if (event.key === 'Escape') closePanel();
          }}>
            <div className="section-heading">
              <h1 id="results-title" tabIndex={-1}>Search Jerseys</h1>
              <button className="icon" aria-label="Close search" onClick={closePanel}><X /></button>
            </div>
            <form className="search-box" onSubmit={event => {
              event.preventDefault();
              openPanel(null);
              router.push(shopSearch);
            }}>
              <Search size={20} />
              <input ref={search} type="search" aria-label="Search jerseys, clubs or countries" placeholder="Search jerseys, clubs or countries" maxLength={120} value={query} onChange={event => setQuery(event.target.value)} />
              <button type="submit" className="text-link">Browse results <span aria-hidden="true">↗</span></button>
            </form>
            <p className="result-count" role="status">{filtered.length ? `${filtered.length} ${filtered.length === 1 ? 'jersey' : 'jerseys'}` : 'No jerseys found.'}</p>
            <ProductGrid products={filtered} onProductLink={() => openPanel(null)} />
          </section>
        ) : children}
      </main>
      {auth ? <AuthFooter onInfo={openInfo} /> : minimalChrome ? <CheckoutFooter onInfo={openInfo} showPrivacy={checkout} /> : <Footer pathname={pathname} onInfo={openInfo} onShop={() => openPanel(null)} />}
      <BagPreview />
      <dialog className="info-dialog" ref={dialog} aria-labelledby="info-title" onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <div className="drawer-heading"><h2 id="info-title">{info}</h2><button className="icon" aria-label="Close details" onClick={() => dialog.current?.close()}><X /></button></div>
        <p>{messages[info]}</p>
      </dialog>
    </StorefrontContext.Provider>
  );
}
