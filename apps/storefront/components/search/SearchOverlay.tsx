'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition, type KeyboardEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownLeft, ArrowRight, Search, X } from 'lucide-react';
import { cleanSearch, searchHref, searchLimit, searchProducts } from '../../lib/search';
import { searchDiscovery, selectedProductsFor, type SearchLink } from '../../lib/search-discovery';
import { teamArtwork } from '../../lib/team-artwork';
import { useStorefront } from '../layout/StorefrontContext';
import { ProductGrid } from '../products/ProductGrid';
import { ProductGridSkeleton } from '../shared/Loading';
import { useDelayedPending } from '../shared/useDelayedPending';
import { clearRecentSearches, readRecentSearches, rememberSearch } from './recent';

function LinkGroup({ title, entries, close, record = false, clear }: {
  title: string; entries: readonly SearchLink[]; close: () => void; record?: boolean; clear?: () => void;
}) {
  const { images, catalogue, products } = useStorefront();
  if (!entries.length) return null;

  return <section className="jersey-search-group">
    <header><h2>{title}</h2>{clear && <button className="jersey-search-text" type="button" onClick={clear}>Clear recent searches</button>}</header>
    <ul>{entries.map(entry => {
      const art = entry.club || entry.flag;
      const image = art ? catalogue?.teams.find(team => team.slug === art && team.image && images.has(team.image))?.image
        ?? teamArtwork(art, !!entry.club, images) : undefined;
      return <li key={entry.id}><Link href={entry.href} data-search-suggestion="" onNavigate={() => {
        if (record) rememberSearch(entry.label, products);
        close();
      }}>
        {image && <Image src={image} alt="" width={23} height={19} unoptimized />}
        <span>{entry.label}</span><ArrowRight size={13} aria-hidden="true" />
      </Link></li>;
    })}</ul>
  </section>;
}

export function SearchOverlay({ trigger, initialQuery, onClose }: {
  trigger: HTMLButtonElement; initialQuery: string; onClose: () => void;
}) {
  const { catalogue, products } = useStorefront();
  const selectedProducts = selectedProductsFor(products);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [draft, setDraft] = useState(initialQuery);
  const [recent, setRecent] = useState<string[]>([]);
  const currentQuery = cleanSearch(draft);
  const query = useDeferredValue(currentQuery);
  const [retrying, startRetry] = useTransition();
  const pending = query !== currentQuery || retrying;
  const showSkeleton = useDelayedPending(pending);
  const results = useMemo(() => query ? searchProducts(products, query) : [], [query, products]);
  const discovery = useMemo(() => searchDiscovery(results, query, catalogue), [results, query, catalogue]);
  const unavailable = catalogue?.revision === -1;
  const displayed = query ? results.slice(0, 4) : selectedProducts;

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const root = document.documentElement;
    const scrollbarWidth = window.innerWidth - root.clientWidth;
    root.style.setProperty('--jersey-search-gutter', `${scrollbarWidth}px`);
    if (!node.open) node.showModal();
    input.current?.focus();
    const closeOnHistory = () => node.close();
    window.addEventListener('popstate', closeOnHistory);
    return () => {
      window.removeEventListener('popstate', closeOnHistory);
      root.style.removeProperty('--jersey-search-gutter');
    };
  }, []);

  useEffect(() => {
    setRecent(readRecentSearches(products));
  }, [products]);

  function close(animate = false) {
    const node = dialog.current;
    if (!node?.open) return;
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      node.close();
      return;
    }
    if (node.dataset.closing !== undefined) return;
    node.dataset.closing = '';
    const exit = node.animate(
      [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-8px)' }],
      { duration: 160, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' },
    );
    void exit.finished.then(() => node.close()).catch(() => undefined);
  }

  function keyboard(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      close(true);
      return;
    }
    if (pending || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    const shortcuts = Array.from(dialog.current?.querySelectorAll<HTMLAnchorElement>('[data-search-suggestion]') ?? []);
    const target = event.target;
    if (target !== input.current && !shortcuts.includes(target as HTMLAnchorElement)) return;
    if (!shortcuts.length) return;
    event.preventDefault();
    const index = shortcuts.indexOf(target as HTMLAnchorElement);
    if (index === 0 && event.key === 'ArrowUp') { input.current?.focus(); return; }
    const next = event.key === 'ArrowDown' ? Math.min(index + 1, shortcuts.length - 1) : index < 0 ? shortcuts.length - 1 : index - 1;
    shortcuts[next]?.focus();
  }

  return <dialog ref={dialog} id="jersey-search-dialog" className="jersey-search-dialog" aria-label="Search JerseyTZ"
    onKeyDown={keyboard} onClick={event => { if (event.target === event.currentTarget) close(true); }}
    onClose={() => { onClose(); if (trigger.isConnected) trigger.focus({ preventScroll: true }); }}>
    <div className="jersey-search-content">
      <div className="jersey-search-top">
        <div className="shell jersey-search-bar">
          <Link className="wordmark" href="/" aria-label="JerseyTZ home" onNavigate={() => close()}>JERSEY<strong>TZ</strong><span>.</span></Link>
          <form role="search" action="/search" onSubmit={event => {
            event.preventDefault();
            if (!currentQuery) return;
            rememberSearch(currentQuery, products);
            close();
            router.push(searchHref(currentQuery));
          }}>
            <button type="submit" className="icon jersey-search-submit" aria-label="Submit search"><Search size={20} aria-hidden="true" /></button>
            <input ref={input} type="search" name="q" aria-label="Search jerseys, teams or brands"
              placeholder="Search jerseys, teams or brands" enterKeyHint="search" autoComplete="off"
              aria-describedby="jersey-search-keyboard" maxLength={searchLimit} value={draft} onChange={event => setDraft(event.target.value)} />
            {draft && <button type="button" className="icon" aria-label="Clear search" onClick={() => { setDraft(''); input.current?.focus(); }}><X size={17} aria-hidden="true" /></button>}
          </form>
          <button type="button" className="jersey-search-cancel" aria-label="Close search" onClick={() => close(true)}>
            <span>Cancel</span><X aria-hidden="true" size={20} />
          </button>
        </div>
      </div>
      <p id="jersey-search-keyboard" className="shopping-sr-only">Use the arrow keys to move through suggestions, or press Enter to search.</p>
      <p className="shopping-sr-only" role="status">{pending ? 'Updating search results…' : unavailable ? 'Search is temporarily unavailable.' : query ? `${results.length} matching ${results.length === 1 ? 'jersey' : 'jerseys'}` : 'Search suggestions available.'}</p>
      <div className="shell jersey-search-body" data-query={query ? '' : undefined}>
        <aside className="jersey-search-links" aria-label="Search suggestions" inert={pending}>
          {!query && <LinkGroup title="Recent searches" close={() => close()} record entries={recent.map(label => ({ label, id: label, href: searchHref(label) }))}
            clear={() => { clearRecentSearches(); setRecent([]); input.current?.focus(); }} />}
          <LinkGroup title={query && results.length ? 'Suggested searches' : 'Popular searches'} close={() => close()} record entries={query && !results.length ? searchDiscovery([], '').suggestions : discovery.suggestions} />
          <LinkGroup title={query ? 'Teams' : 'Featured teams'} close={() => close()} entries={discovery.teams} />
          <LinkGroup title="Leagues" close={() => close()} entries={discovery.leagues} />
          <LinkGroup title="Brands" close={() => close()} entries={discovery.brands} />
          <LinkGroup title={query ? 'Collections' : 'Featured collections'} close={() => close()} entries={discovery.collections} />
        </aside>
        <section className="jersey-search-products" aria-busy={pending} aria-label={query ? 'Matching products' : 'Selected jerseys'}>
          <header>
            <div><h2>{pending ? 'Updating results…' : unavailable ? 'Search is temporarily unavailable.' : query ? (results.length ? 'Matching jerseys' : 'No matches found.') : 'Discover jerseys'}</h2>
              {!pending && query && results.length > 0 && <p>{results.length} {results.length === 1 ? 'result' : 'results'}</p>}
            </div>
            {!pending && !!results.length && <Link className="jersey-search-text" href={searchHref(query)} onNavigate={() => { rememberSearch(query, products); close(); }}>
              View all results <ArrowRight size={15} aria-hidden="true" />
            </Link>}
          </header>
          {showSkeleton ? <ProductGridSkeleton /> : null}
          <div inert={pending} hidden={showSkeleton || (pending && !displayed.length)}>
            {unavailable
              ? <div className="jersey-search-empty">
                <p>Try loading the catalogue again, or visit the shop.</p>
                <button type="button" className="jersey-search-text" onClick={() => {
                  input.current?.focus();
                  startRetry(() => router.refresh());
                }}>Try again</button>
                <Link className="jersey-search-text" href="/shop" onNavigate={() => close()}>Browse jerseys</Link>
              </div>
              : displayed.length > 0
              ? <ProductGrid products={displayed} sizes="(max-width: 700px) 46vw, (max-width: 1100px) 32vw, 234px" onProductLink={() => { if (query) rememberSearch(query, products); close(); }} />
              : <div className="jersey-search-empty">
                <p>No jerseys match “{query}”. Try another team, brand or jersey name.</p>
                <Link className="jersey-search-text" href={searchHref(query)} onNavigate={() => { rememberSearch(query, products); close(); }}>
                  See search results <ArrowDownLeft size={15} aria-hidden="true" />
                </Link>
              </div>}
          </div>
        </section>
      </div>
    </div>
  </dialog>;
}
