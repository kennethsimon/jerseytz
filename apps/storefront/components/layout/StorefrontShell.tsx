'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import type { PublishedCatalogue } from '@jerseytz/contracts';
import {
  defaultLocale,
  locales,
  products as seedProducts,
  type Product,
} from '../../lib/catalogue';
import type { PublicStorefrontCms } from '../../lib/local-cms';
import { authRoutes } from '../../lib/auth/routes';
import { AuthFooter, AuthHeader } from '../auth/AuthChrome';
import { SearchOverlay } from '../search/SearchOverlay';
import { cleanSearch } from '../../lib/search';
import { CheckoutFooter, CheckoutHeader } from '../checkout/CheckoutChrome';
import { Footer } from './Footer';
import { Header } from './Header';
import { BagPreview } from '../bag/BagPreview';
import { BagProvider, useBag } from '../bag/BagProvider';
import { quantityTotal } from '../../lib/bag';
import { StorefrontContext } from './StorefrontContext';
import { feedback } from '../../lib/feedback';
import { commerceApi } from '../../lib/commerce-api';
import { createBehavioralTracker } from '../../lib/analytics/posthog';

const storefrontTracker = createBehavioralTracker();

const wishlistKey = 'jerseytz-wishlist';

function readWishlist(raw: string | null, products: Product[]): string[] {
  try {
    const stored: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(stored)) return [];
    return products
      .filter(
        ({ id, name }) =>
          stored.includes(id) ||
          stored.includes(name) ||
          (id === 'barcelona' && stored.includes('Barcelona')),
      )
      .map(({ id }) => id);
  } catch {
    return [];
  }
}

export function StorefrontShell({
  images,
  catalogue,
  liveCatalogue,
  cms,
  children,
}: {
  catalogue?: PublishedCatalogue;
  liveCatalogue: boolean;
  cms?: PublicStorefrontCms;
  images: string[];
  children: React.ReactNode;
}) {
  const products = catalogue?.products ?? seedProducts;
  return (
    <BagProvider key={catalogue?.revision ?? 0} products={products} live={liveCatalogue}>
      <StorefrontContent
        images={images}
        catalogue={catalogue}
        liveCatalogue={liveCatalogue}
        cms={cms}
        products={products}
      >
        {children}
      </StorefrontContent>
    </BagProvider>
  );
}

function StorefrontContent({
  images,
  products,
  catalogue,
  liveCatalogue,
  cms,
  children,
}: {
  catalogue?: PublishedCatalogue;
  liveCatalogue: boolean;
  cms?: PublicStorefrontCms;
  products: Product[];
  images: string[];
  children: React.ReactNode;
}) {
  const { items } = useBag();
  const pathname = usePathname();
  const auth =
    Object.values(authRoutes).some(route => route === pathname) ||
    (process.env.NODE_ENV === 'development' && pathname.startsWith('/dev/auth/'));
  const checkout = pathname === '/checkout';
  const payment = pathname.startsWith('/checkout/payment');
  const orders = /^\/(?:track-order|order\/confirmation)(?:\/|$)/.test(pathname);
  const preview =
    process.env.NODE_ENV === 'development' && pathname.startsWith('/dev/post-checkout/');
  const minimalChrome = checkout || payment || orders || preview;
  const [search, setSearch] = useState<{
    trigger: HTMLButtonElement;
    path: string;
    query: string;
  } | null>(null);
  const activeSearch = search?.path === pathname ? search : null;
  const [saved, setSaved] = useState<string[]>([]);
  const latestSaved = useRef<string[] | null>(null);
  const [wishlistLoaded, setWishlistLoaded] = useState(false);
  const wishlistAuthenticated = useRef(false);
  const wishlistQueue = useRef<Promise<void>>(Promise.resolve());
  const dialog = useRef<HTMLDialogElement>(null);
  const productIds = useMemo(() => new Set(products.map(product => product.id)), [products]);
  const imageSet = useMemo(() => new Set(images), [images]);

  function currentSaved() {
    if (latestSaved.current) return latestSaved.current;
    try {
      latestSaved.current = readWishlist(localStorage.getItem(wishlistKey), products);
    } catch {
      latestSaved.current = [];
    }
    return latestSaved.current;
  }

  useEffect(() => {
    setSaved(currentSaved());
    let mounted = true;
    if (liveCatalogue) {
      void commerceApi<string[]>('account/wishlist')
        .then(ids => {
          if (!mounted) return;
          wishlistAuthenticated.current = true;
          latestSaved.current = ids;
          setSaved(ids);
        })
        .catch(() => undefined)
        .finally(() => { if (mounted) setWishlistLoaded(true); });
    } else {
      setWishlistLoaded(true);
    }
    function sync(event: StorageEvent) {
      if (
        wishlistAuthenticated.current ||
        event.storageArea !== localStorage ||
        (event.key !== wishlistKey && event.key !== null)
      )
        return;
      latestSaved.current = readWishlist(event.newValue, products);
      setSaved(latestSaved.current);
    }
    window.addEventListener('storage', sync);
    return () => {
      mounted = false;
      window.removeEventListener('storage', sync);
    };
  }, [liveCatalogue]);

  function updateSaved(next: string[]) {
    const previous = currentSaved();
    if (wishlistAuthenticated.current) {
      const added = next.find(id => !previous.includes(id));
      const removed = previous.find(id => !next.includes(id));
      if (!added && !removed) return;
      wishlistQueue.current = wishlistQueue.current.then(async () => {
        try {
          const ids = added
            ? await commerceApi<string[]>('account/wishlist/items', 'POST', { productId: added })
            : await commerceApi<string[]>(
                'account/wishlist/items/' + encodeURIComponent(removed!),
                'DELETE',
              );
          latestSaved.current = ids;
          setSaved(ids);
          feedback.success(added ? 'Saved to your wishlist' : 'Removed from your wishlist', { id: 'wishlist' });
        } catch {
          feedback.error('Couldn’t update your wishlist', { id: 'wishlist', description: 'Please try again.' });
        }
      });
      return;
    }
    latestSaved.current = next;
    setSaved(next);
    feedback.success(next.length > previous.length ? 'Saved to your wishlist' : 'Removed from your wishlist', { id: 'wishlist' });
    try {
      localStorage.setItem(wishlistKey, JSON.stringify(next));
    } catch {
      /* Keep the in-session wishlist. */
    }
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

  useEffect(() => {
    if (!storefrontTracker.isConfigured) return;
    storefrontTracker.recordPageView(pathname);
    if (pathname.startsWith('/products/')) {
      const slug = pathname.slice('/products/'.length).split('/')[0];
      const matched = products.find(p => p.slug === slug);
      if (matched) storefrontTracker.recordProductView(matched.id, matched.category);
    } else if (pathname === '/checkout') {
      storefrontTracker.recordCheckoutStep('checkout_started');
    } else if (
      pathname === '/national-teams' ||
      pathname === '/club-jerseys' ||
      pathname === '/retro-jerseys' ||
      pathname === '/new-arrivals'
    ) {
      storefrontTracker.recordCollectionView(pathname.slice(1));
    }
  }, [pathname, products]);

  function openSearch(trigger: HTMLButtonElement) {
    const query =
      pathname === '/search' ? new URLSearchParams(window.location.search).get('q') : null;
    setSearch({ trigger, path: pathname, query: cleanSearch(query ?? '') });
  }

  function openLanguage() {
    dialog.current?.showModal();
  }

  function toggleSaved(id: string) {
    const previous = currentSaved();
    if (previous.includes(id)) updateSaved(previous.filter(item => item !== id));
    else saveProduct(id);
  }

  const maintenance = cms?.storeConfig?.maintenance;
  const inMaintenanceMode =
    maintenance?.availabilityMode === 'maintenance' &&
    !pathname.startsWith('/track-order') &&
    !pathname.startsWith('/order-confirmation') &&
    !pathname.startsWith('/order/confirmation');

  return (
    <StorefrontContext.Provider
      value={{
        catalogue,
        liveCatalogue,
        cms,
        products,
        images: imageSet,
        saved,
        wishlistReady: wishlistLoaded,
        saveProduct,
        toggleSaved,
      }}
    >
      {inMaintenanceMode ? (
        <main
          id="main"
          style={{
            minHeight: '100dvh',
            display: 'grid',
            placeItems: 'center',
            padding: '32px 20px',
            background: '#fff',
            color: '#09090b',
          }}
        >
          <section style={{ maxWidth: 520, textAlign: 'center', display: 'grid', gap: 14 }}>
            <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: '-0.05em' }}>
              {cms?.storeConfig?.logoPrimary || 'JERSEYTZ'}
              <span style={{ color: '#e60032' }}>{cms?.storeConfig?.logoAccent || '.'}</span>
            </div>
            <h1
              style={{
                fontSize: 'clamp(28px, 4vw, 38px)',
                fontWeight: 800,
                letterSpacing: '-0.03em',
                margin: 0,
              }}
            >
              {maintenance.title}
            </h1>
            <p style={{ color: '#52525b', fontSize: 15, lineHeight: 1.6, margin: 0 }}>
              {maintenance.message}
            </p>
            {maintenance.expectedReopenAt && (
              <p style={{ fontSize: 13, color: '#52525b', margin: 0 }}>
                Expected reopening: <strong>{maintenance.expectedReopenAt}</strong>
              </p>
            )}
            {maintenance.supportContact && (
              <p style={{ fontSize: 13, color: '#52525b', margin: 0 }}>
                Support: <strong>{maintenance.supportContact}</strong>
              </p>
            )}
            <div style={{ paddingTop: 8 }}>
              <Link
                href="/track-order"
                className="shopping-primary"
                style={{ display: 'inline-flex', padding: '11px 20px' }}
              >
                Track an existing order
              </Link>
            </div>
          </section>
        </main>
      ) : (
        <>
          {auth ? (
            <AuthHeader />
          ) : minimalChrome ? (
            <CheckoutHeader back={checkout ? 'bag' : payment || preview ? 'checkout' : 'shop'} />
          ) : (
            <Header
              searchOpen={!!activeSearch}
              pathname={pathname}
              count={saved.length}
              bagCount={quantityTotal(items)}
              onSearch={openSearch}
              onLanguage={openLanguage}
              cms={cms}
            />
          )}
          <main id="main">
            {catalogue?.revision === -1 && (
              <p className="shell catalogue-note" role="status">
                The product catalogue is temporarily unavailable. Please try again later.
              </p>
            )}
            {children}
          </main>
          {auth ? (
            <AuthFooter />
          ) : minimalChrome ? (
            <CheckoutFooter showPrivacy={checkout} />
          ) : (
            <Footer cms={cms} />
          )}
        </>
      )}
      {activeSearch && (
        <SearchOverlay
          trigger={activeSearch.trigger}
          initialQuery={activeSearch.query}
          onClose={() => setSearch(null)}
        />
      )}
      <BagPreview />
      <dialog
        className="info-dialog"
        ref={dialog}
        aria-labelledby="info-title"
        onClick={event => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="drawer-heading">
          <h2 id="info-title">Language</h2>
          <button
            className="icon"
            aria-label="Close details"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>
          {locales[defaultLocale].label} is selected. {locales.sw.label} is coming in a future
          release.
        </p>
      </dialog>
    </StorefrontContext.Provider>
  );
}
