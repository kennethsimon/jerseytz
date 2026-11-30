'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { defaultLocale, locales, products } from '../../lib/catalogue';
import { authRoutes } from '../../lib/auth/routes';
import { AuthFooter, AuthHeader } from '../auth/AuthChrome';
import { SearchOverlay } from '../search/SearchOverlay';
import { cleanSearch } from '../../lib/search';
import { CheckoutFooter, CheckoutHeader } from '../checkout/CheckoutChrome';
import { Footer } from './Footer';
import { Header, type Info } from './Header';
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
  const [search, setSearch] = useState<{ trigger: HTMLButtonElement; path: string; query: string } | null>(null);
  const activeSearch = search?.path === pathname ? search : null;
  const [saved, setSaved] = useState<string[]>([]);
  const latestSaved = useRef<string[] | null>(null);
  const [wishlistLoaded, setWishlistLoaded] = useState(false);
  const [info, setInfo] = useState<Info>('Our Story');
  const dialog = useRef<HTMLDialogElement>(null);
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
    if (search && search.path !== pathname) setSearch(null);
  }, [pathname, search]);

  function openSearch(trigger: HTMLButtonElement) {
    const query = pathname === '/search' ? new URLSearchParams(window.location.search).get('q') : null;
    setSearch({ trigger, path: pathname, query: cleanSearch(query ?? '') });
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

  return (
    <StorefrontContext.Provider value={{ images: imageSet, saved, wishlistReady: wishlistLoaded, saveProduct, toggleSaved }}>
      {auth ? <AuthHeader /> : minimalChrome ? <CheckoutHeader back={checkout ? 'bag' : payment || preview ? 'checkout' : 'shop'} />
        : <Header searchOpen={!!activeSearch} pathname={pathname} count={saved.length} bagCount={quantityTotal(items)} onSearch={openSearch} onInfo={openInfo} />}
      <main id="main">{children}</main>
      {auth ? <AuthFooter onInfo={openInfo} /> : minimalChrome ? <CheckoutFooter onInfo={openInfo} showPrivacy={checkout} /> : <Footer onInfo={openInfo} />}
      {activeSearch && <SearchOverlay trigger={activeSearch.trigger} initialQuery={activeSearch.query} onClose={() => setSearch(null)} />}
      <BagPreview />
      <dialog className="info-dialog" ref={dialog} aria-labelledby="info-title" onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <div className="drawer-heading"><h2 id="info-title">{info}</h2><button className="icon" aria-label="Close details" onClick={() => dialog.current?.close()}><X /></button></div>
        <p>{messages[info]}</p>
      </dialog>
    </StorefrontContext.Provider>
  );
}
