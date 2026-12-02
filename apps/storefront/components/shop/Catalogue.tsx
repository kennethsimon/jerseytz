'use client';

import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, ChevronDown, ChevronRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { formatPrice } from '../../lib/catalogue';
import { catalogueMatches, filterLabels, filterOptions, readSelections, scopedProducts, searchSortOptions, sortOptions, visibleFilters, type Filter, type Scope } from '../../lib/shop';
import { cleanSearch, searchLimit, searchProducts } from '../../lib/search';
import { curatedSearchesFor, selectedProductsFor } from '../../lib/search-discovery';
import { rememberSearch } from '../search/recent';
import { useStorefront } from '../layout/StorefrontContext';
import { ProductGrid } from '../products/ProductGrid';
import { Discovery } from './Discovery';
import { FilterGroups } from './Filters';

const pageSize = 4;
const catalogueSizes = 'auto, (max-width: 610px) 46vw, (max-width: 950px) 31vw, (max-width: 1500px) 24vw, 330px';

export function Catalogue({ scope }: { scope: Scope }) {
  const searchParams = useSearchParams();
  const { catalogue, liveCatalogue, products } = useStorefront();
  const searchMode = scope.path === '/search';
  const options = useMemo(() => filterOptions(scope, catalogue), [scope, catalogue]);
  const items = useMemo(() => scopedProducts(scope, undefined, catalogue), [scope, catalogue]);
  const sorts = useMemo(() => searchMode ? searchSortOptions(items) : sortOptions, [items, searchMode]);
  const selected = readSelections(searchParams, options, sorts);
  const { filters, query, sort, min, max, page } = selected;
  const ranked = useMemo(() => searchProducts(items, query), [items, query]);
  const { results, counts } = catalogueMatches(ranked, selected, !!scope.collectionIds);
  const shown = Math.min(page * pageSize, results.length);
  const drawer = useRef<HTMLDialogElement>(null);
  const sidebarId = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const [filtersHidden, setFiltersHidden] = useState(false);
  const teamLabel = scope.category === 'club' ? 'Club' : scope.category === 'national' ? 'National team' : filterLabels.team;

  function change(update: (next: URLSearchParams) => void, pagination = false) {
    const next = new URLSearchParams(window.location.search);
    const current = next.toString();
    if (!pagination) next.delete('page');
    update(next);
    const suffix = next.toString();
    if (suffix !== current) window.history.pushState(null, '', suffix ? `${scope.path}?${suffix}` : scope.path);
  }

  function toggle(key: Filter, value: string) {
    change(next => {
      if (next.getAll(key).includes(value)) next.delete(key, value);
      else next.append(key, value);
    });
  }

  function updatePrice(minimum: string, maximum: string) {
    change(next => {
      if (minimum) next.set('min', minimum);
      else next.delete('min');
      if (maximum) next.set('max', maximum);
      else next.delete('max');
    });
  }

  function clear() {
    change(next => {
      for (const key of [...Object.keys(filterLabels), 'min', 'max']) next.delete(key);
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = cleanSearch(String(new FormData(event.currentTarget).get('q') ?? ''));
    if (searchMode) rememberSearch(value, products);
    change(next => {
      if (value) next.set('q', value);
      else next.delete('q');
    });
  }

  const chips = (Object.keys(filterLabels) as Filter[]).flatMap(key => filters[key].map(value => ({
    label: `${key === 'team' ? teamLabel : filterLabels[key]}: ${options[key].find(([option]) => option === value)?.[1] ?? value}`,
    id: `${key}-${value}`,
    remove: () => toggle(key, value),
  })));
  if (min !== undefined) chips.push({ label: `From ${formatPrice(min)}`, id: 'min', remove: () => updatePrice('', max?.toString() ?? '') });
  if (max !== undefined) chips.push({ label: `To ${formatPrice(max)}`, id: 'max', remove: () => updatePrice(min?.toString() ?? '', '') });

  const count = `${results.length} ${results.length === 1 ? 'jersey' : 'jerseys'}`;
  const resultCount = searchMode ? `${results.length} ${results.length === 1 ? 'result' : 'results'}${query ? ` for “${query}”` : ''}` : count;
  const comingSoon = !items.length && !query && !chips.length;
  const groupProps = {
    options, groups: visibleFilters(scope, filters).filter(key => !searchMode || options[key].length > 0), counts,
    teamLabel, filters, min, max, onToggle: toggle, onPrice: updatePrice,
  };

  return (
    <div className={`shell shop-page catalogue-page${searchMode ? ' dedicated-search-page' : ''}`}>
      <nav className="shop-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link><ChevronRight size={12} aria-hidden="true" />
        {scope.path !== '/shop' && <><Link href="/shop">Shop</Link><ChevronRight size={12} aria-hidden="true" /></>}
        {scope.section && <><Link href="/shop/club-jerseys">{scope.section}</Link><ChevronRight size={12} aria-hidden="true" /></>}
        <span aria-current="page">{searchMode || query ? 'Search' : scope.path === '/shop' ? 'Shop' : scope.title}</span>
      </nav>

      <header className="shop-intro">
        <h1>{searchMode || query ? 'Search Results' : scope.title}</h1>
        {!searchMode && <p>{query ? `Jerseys matching “${query}”.` : scope.description}</p>}
        {(searchMode || query || scope.path === '/shop') && (
          <form key={query} className="shop-search" role="search" onSubmit={submit}>
            <Search size={17} aria-hidden="true" />
            <input ref={searchInput} type="search" name="q" aria-label="Search the catalogue" placeholder="Search by team, brand or season" defaultValue={query} maxLength={searchLimit} />
            <button type="submit" className="text-link">Search</button>
          </form>
        )}
      </header>

      {!searchMode && <Discovery scope={scope} filters={filters} />}

      <div className="shop-toolbar">
        <p className="shop-total" role="status">{resultCount}</p>
        <div className="shop-toolbar-actions">
          <button type="button" className="shop-outline shop-desktop-trigger" aria-expanded={!filtersHidden} aria-controls={sidebarId}
            onClick={() => setFiltersHidden(hidden => !hidden)}>
            <SlidersHorizontal size={16} aria-hidden="true" /> {filtersHidden ? 'Show filters' : 'Hide filters'}
          </button>
          <button type="button" className="shop-outline shop-mobile-trigger" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
            <SlidersHorizontal size={16} aria-hidden="true" /> Filters{chips.length ? ` (${chips.length})` : ''}
          </button>
          <label className="shop-sort">
            <span>Sort by</span>
            <select aria-label="Sort by" value={sort} onChange={event => change(next => {
              if (event.target.value === sorts[0][0]) next.delete('sort');
              else next.set('sort', event.target.value);
            })}>
              {sorts.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </label>
        </div>
      </div>

      {!!chips.length && (
        <div className="shop-chips" aria-label="Active filters">
          {chips.map(chip => <button type="button" className="shop-chip" key={chip.id} onClick={chip.remove} aria-label={`Remove ${chip.label}`}>{chip.label}<X size={14} aria-hidden="true" /></button>)}
          <button type="button" className="shop-clear" onClick={clear}>Clear filters</button>
        </div>
      )}

      <div className="shop-layout" data-filters-hidden={filtersHidden ? '' : undefined}>
        <aside id={sidebarId} className="shop-sidebar" aria-label="Catalogue filters" hidden={filtersHidden}>
          <div className="shop-filter-heading"><h2>Filters</h2>{!!chips.length && <button type="button" className="shop-clear" onClick={clear}>Clear all</button>}</div>
          <FilterGroups {...groupProps} />
        </aside>
        <section className="shop-results" aria-label="Catalogue results">
          {results.length > 0 ? (
            <>
              <ProductGrid products={results.slice(0, shown)} sizes={catalogueSizes} />
              {results.length > pageSize && (
                <div className="shop-pagination">
                  <span>Showing {shown} of {results.length} jerseys</span>
                  {shown < results.length && <button className="shop-outline" type="button" onClick={() => change(next => next.set('page', String(page + 1)), true)}>Load more <ArrowRight size={15} aria-hidden="true" /></button>}
                </div>
              )}
            </>
          ) : searchMode ? (
            <SearchEmpty query={query} chips={chips.length} clear={clear}
              edit={() => { searchInput.current?.scrollIntoView({ block: 'center' }); searchInput.current?.focus(); }}
              suggest={value => { rememberSearch(value, products); change(next => next.set('q', value)); }} />
          ) : (
            <div className="shop-empty">
              <h2>{comingSoon ? 'Coming Soon' : 'No Jerseys Found'}</h2>
              <p>{comingSoon ? 'This collection is still being prepared. Explore the jerseys in our current catalogue.' : 'Try adjusting your filters to discover more jerseys.'}</p>
              {chips.length ? <button type="button" className="shop-dark-button" onClick={clear}>Clear Filters</button> : query
                ? <button type="button" className="shop-dark-button" onClick={() => change(next => next.delete('q'))}>Clear Search</button>
                : <Link className="shop-dark-button" href="/shop">Shop All Jerseys <ArrowRight size={16} aria-hidden="true" /></Link>}
            </div>
          )}
          {!liveCatalogue && <p className="shop-preview">Catalogue preview · Sample prices and sizes · Stock unverified</p>}
        </section>
      </div>

      <dialog className="shop-drawer" ref={drawer} aria-labelledby="shop-drawer-title" onClick={event => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
        <div className="shop-drawer-body">
          <div className="shop-drawer-top">
            <h2 id="shop-drawer-title">Filters{chips.length ? ` (${chips.length})` : ''}</h2>
            <button type="button" className="shop-clear" onClick={clear} disabled={!chips.length}>Clear all</button>
            <button type="button" className="icon" aria-label="Close filters" onClick={() => drawer.current?.close()}><X /></button>
          </div>
          <div className="shop-drawer-filters"><FilterGroups {...groupProps} /></div>
          <div className="shop-drawer-bottom"><button type="button" className="shop-dark-button" onClick={() => drawer.current?.close()}>Show {count}</button></div>
        </div>
      </dialog>
    </div>
  );
}


function SearchEmpty({ query, chips, clear, edit, suggest }: {
  query: string; chips: number; clear: () => void; edit: () => void; suggest: (value: string) => void;
}) {
  const { products } = useStorefront();
  const curatedSearches = curatedSearchesFor(products);
  const selectedProducts = selectedProductsFor(products);
  return <>
    <div className="shop-empty dedicated-search-empty">
      <h2>{chips ? 'No matches with these filters.' : 'No matches found.'}</h2>
      <p>{chips ? 'Clear your filters to see more results.' : `We couldn’t find any jerseys matching “${query}”. Try another team, brand or jersey name.`}</p>
      <button type="button" className="shop-dark-button" onClick={chips ? clear : edit}>{chips ? 'Clear All Filters' : 'Edit Search'}</button>
      <div className="dedicated-search-discovery">
        <Link className="jersey-search-text" href="/shop/club-jerseys">Explore Club Jerseys <ArrowRight size={15} aria-hidden="true" /></Link>
        <Link className="jersey-search-text" href="/shop/national-teams">Explore National Teams <ArrowRight size={15} aria-hidden="true" /></Link>
      </div>
      {!chips && <div className="dedicated-search-discovery" aria-label="Other searches">{curatedSearches.slice(0, 3).map(value =>
        <button className="shop-outline" type="button" key={value} onClick={() => suggest(value)}>{value}</button>)}</div>}
    </div>
    {!chips && selectedProducts.length > 0 && <section className="dedicated-search-selected" aria-label="Selected jerseys">
      <h2>Discover jerseys</h2><ProductGrid products={selectedProducts} sizes={catalogueSizes} />
    </section>}
  </>;
}
