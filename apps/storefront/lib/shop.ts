import type { PublishedCatalogue } from '../../admin/lib/catalogue/public';
import { brands, categories, jerseyTypes, leagues, products, sizes, type Product } from './catalogue';
import { cleanSearch } from './search';
import { editorialRoutes, storefrontConfig } from './storefront-config';

export const sortOptions = [
  ['featured', 'Featured'], ['newest', 'Newest'], ['price-asc', 'Price: low to high'],
  ['price-desc', 'Price: high to low'], ['name', 'Name: A–Z'],
] as const;

type Discovery = { label: string; href: string; count?: number };
type Option = readonly [string, string];
export type Scope = {
  title: string;
  description: string;
  path: string;
  section?: string;
  category?: Product['category'];
  league?: NonNullable<Product['league']>;
  brand?: Product['brand'];
  club?: string;
  newest?: boolean;
  collectionIds?: readonly string[];
  metaTitle?: string;
  metaDescription?: string;
  discovery: 'main' | 'clubs' | 'national';
};

const root: Scope = {
  title: 'All Jerseys', description: 'Explore club and national team football jerseys in the JerseyTZ catalogue.',
  path: '/shop', discovery: 'main',
};
export const searchScope: Scope = { ...root, title: 'Search Results', description: 'Search the JerseyTZ catalogue.', path: '/search' };

const clubScope: Scope = {
  title: 'Club Jerseys', description: "Wear your club colours. Discover football jerseys from the world's biggest clubs.",
  path: '/shop/club-jerseys', category: 'club', discovery: 'clubs',
};
const nationalScope: Scope = {
  title: 'National Team Jerseys', description: 'Represent your country. Explore national team kits from around the world.',
  path: '/shop/national-teams', category: 'national', discovery: 'national',
};
const sections: Record<string, Scope> = {
  'club-jerseys': clubScope,
  'national-teams': nationalScope,
  'retro-jerseys': { title: 'Retro & Classic Jerseys', description: 'Revisit the kits and colours that shaped the game.', path: editorialRoutes['retro-jerseys'], category: 'retro', discovery: 'main' },
  'new-arrivals': { title: 'New Arrivals', description: 'Discover verified new additions to the JerseyTZ catalogue.', path: editorialRoutes['new-arrivals'], newest: true, discovery: 'main' },
  collections: { title: 'Collections', description: 'Explore jerseys by club, country or era and find the colours you wear.', path: editorialRoutes.collections, discovery: 'main' },
};

export function resolveScope(segments: string[] = [], live?: PublishedCatalogue): Scope | undefined {
  if (segments.length === 0) return root;
  const [type, slug] = segments;
  if (segments.length === 1) return Object.hasOwn(sections, type) ? sections[type] : undefined;
  if (segments.length !== 2) return undefined;

  if (type === 'collection') {
    const collection = live?.collections.find(row => row.slug === slug && row.href);
    if (collection) return { ...root, title: collection.name, description: collection.description, path: `/shop/collection/${slug}`,
      collectionIds: collection.productIds, metaTitle: collection.title, metaDescription: collection.meta };
  }
  if (type === 'league') {
    const league = (live?.leagues ?? leagues).find(([id]) => id === slug);
    if (league) return { ...clubScope, title: `${league[1]} Jerseys`, description: `Explore club jerseys from the ${league[1]}.`, path: `/shop/league/${slug}`, section: 'Club Jerseys', league: league[0] };
  }
  if (type === 'club') {
    const product = (live?.products ?? products).find(item => item.teamSlug === slug && item.club);
    if (product?.club) return { ...clubScope, title: `${product.club} Jerseys`, description: `Discover ${product.club} jerseys in the JerseyTZ catalogue.`, path: `/shop/club/${slug}`, section: 'Club Jerseys', club: product.teamSlug };
  }
  if (type === 'brand') {
    const brand = (live?.brands.map(row => [row.slug,row.name] as const) ?? brands).find(([id]) => id === slug);
    if (brand) return { ...root, title: `${brand[1]} Jerseys`, description: `Explore football jerseys by ${brand[1]} in the JerseyTZ catalogue.`, path: `/shop/brand/${slug}`, brand: brand[0] };
  }
}

const collator = new Intl.Collator('en', { numeric: true });

function newestFirst(a: Product, b: Product) {
  if (a.createdAt && b.createdAt) return b.createdAt.localeCompare(a.createdAt);
  return collator.compare(b.season, a.season);
}

function isNewArrival(product: Product, now: number) {
  if (product.newArrival !== undefined) return product.newArrival;
  const windowDays = storefrontConfig.newArrivalWindowDays;
  if (!windowDays || windowDays < 1) return false;
  const date = Date.parse(product.releasedAt ?? product.createdAt ?? '');
  return date <= now && now - date < windowDays * 86_400_000;
}

export function scopedProducts(scope: Scope, now = Date.now(), live?: PublishedCatalogue) {
  const inventory = live?.products ?? products;
  if (scope.collectionIds) {
    const byId = new Map(inventory.map(product => [product.id, product]));
    return scope.collectionIds.flatMap(id => byId.has(id) ? [byId.get(id)!] : []);
  }
  return inventory.filter(product =>
    (!scope.category || product.category === scope.category) &&
    (!scope.league || product.league === scope.league) &&
    (!scope.club || product.teamSlug === scope.club) &&
    (!scope.brand || product.brand === scope.brand) &&
    (!scope.newest || isNewArrival(product, now)),
  );
}

export const filterLabels = {
  category: 'Category', league: 'League', team: 'Club or national team', size: 'Size',
  brand: 'Brand', season: 'Season', type: 'Jersey type',
} as const;
export type Filter = keyof typeof filterLabels;
export type FilterOptions = Record<Filter, readonly Option[]>;
export type Filters = Record<Filter, string[]>;
export type FacetCounts = ReadonlyMap<Filter, ReadonlyMap<string, number>>;
const filterKeys = Object.keys(filterLabels) as Filter[];

export function teamOptions(items: Product[]) {
  return [...new Map(items.map(product => [product.teamSlug, product.club ?? product.country]))];
}

export function filterOptions(scope: Scope, live?: PublishedCatalogue): FilterOptions {
  const inventory = live?.products ?? products;
  const options: FilterOptions = {
    category: categories, league: live?.leagues ?? leagues,
    team: teamOptions(scopedProducts(scope, undefined, live)),
    size: sizes.filter(size => inventory.some(product => product.availableSizes.includes(size))).map(size => [size, size]),
    brand: live?.brands.map(brand => [brand.slug, brand.name] as const) ?? brands,
    season: [...new Set(inventory.map(product => product.season))].sort((a, b) => collator.compare(b, a)).map(season => [season, season]),
    type: live ? jerseyTypes : jerseyTypes.slice(0,4),
  };
  if (scope.path !== '/search') return options;
  const items = scopedProducts(scope, undefined, live);
  for (const key of filterKeys) {
    options[key] = options[key].filter(([value]) => items.some(product => facetValues[key](product).includes(value)));
  }
  return options;
}

type SortOptions = readonly (typeof sortOptions[number] | readonly ['relevance', 'Relevance'])[];

export function searchSortOptions(items: readonly Product[]): SortOptions {
  const dated = items.length > 0 && items.every(item => item.createdAt && Number.isFinite(Date.parse(item.createdAt)));
  return [['relevance', 'Relevance'], ...sortOptions.filter(([value]) => value !== 'newest' || dated)];
}

export function discoveryLinks(scope: Scope, live?: PublishedCatalogue): Discovery[] {
  if (scope.discovery === 'clubs') {
    const clubs = scopedProducts(clubScope, undefined, live);
    return [
      { label: 'All Clubs', href: clubScope.path, count: clubs.length },
      ...(live?.leagues ?? leagues).map(([id, label]) => ({
        label, href: `/shop/league/${id}`, count: clubs.filter(product => product.league === id).length,
      })),
    ];
  }
  if (scope.discovery === 'national') return [];

  return [
    { label: 'All jerseys', href: root.path },
    ...Object.values(sections).map(section => ({ label: section.title, href: section.path })),
    { label: 'Training apparel', href: editorialRoutes.collections + '#training' },
  ];
}

type ShopParams = Pick<URLSearchParams, 'get' | 'getAll'>;

function readPrice(params: ShopParams, key: string) {
  const value = params.get(key);
  if (!value || !/^\d+$/.test(value)) return undefined;
  const amount = Number(value);
  return Number.isSafeInteger(amount) ? amount : undefined;
}

export function readSelections(params: ShopParams, options: FilterOptions, sorts: SortOptions = sortOptions) {
  const filters = Object.fromEntries(
    filterKeys.map(key => {
      const valid = new Set(options[key].map(([value]) => value));
      return [key, [...new Set(params.getAll(key))].filter(value => valid.has(value))];
    }),
  ) as Filters;

  return {
    filters, min: readPrice(params, 'min'), max: readPrice(params, 'max'),
    sort: sorts.find(([value]) => value === params.get('sort'))?.[0] ?? sorts[0][0],
    query: cleanSearch(params.get('q') ?? ''),
    page: Math.max(1, Math.min(1000, readPrice(params, 'page') ?? 1)),
  };
}

type Selections = ReturnType<typeof readSelections>;

const facetValues: Record<Filter, (product: Product) => readonly string[]> = {
  category: product => [product.category],
  league: product => product.league ? [product.league] : [],
  team: product => [product.teamSlug],
  size: product => product.availableSizes,
  brand: product => [product.brand],
  season: product => [product.season],
  type: product => [product.jerseyType],
};

function matchesFilters(product: Product, filters: Filters, except?: Filter) {
  return filterKeys.every(key => key === except || !filters[key].length ||
    facetValues[key](product).some(value => filters[key].includes(value)));
}

function countFacets(matching: readonly Product[], filters: Filters): FacetCounts {
  return new Map(filterKeys.map(key => {
    const counts = new Map<string, number>();
    for (const product of matching) {
      if (!matchesFilters(product, filters, key)) continue;
      for (const value of facetValues[key](product)) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return [key, counts] as const;
  }));
}

export function visibleFilters(scope: Scope, filters: Filters) {
  return filterKeys.filter(key => {
    if (filters[key].length) return true;
    if (key === 'category') return !scope.category;
    if (key === 'league') return scope.category !== 'national' && !scope.league && !scope.club;
    if (key === 'team') return !scope.club;
    if (key === 'brand') return !scope.brand;
    return true;
  });
}

export function catalogueMatches(ranked: Product[], selected: Selections, preserveOrder = false) {
  const { filters, sort, min, max } = selected;
  const matching = ranked.filter(product =>
    (min === undefined || product.price >= min) && (max === undefined || product.price <= max),
  );
  const results = matching.filter(product => matchesFilters(product, filters));
  const counts = countFacets(matching, filters);
  return { results: preserveOrder && sort === 'featured' ? results : sortMatches(results, sort), counts };
}

function sortMatches(matching: Product[], sort: Selections['sort']) {

  switch (sort) {
    case 'relevance': return matching;
    case 'newest': return matching.sort(newestFirst);
    case 'price-asc': return matching.sort((a, b) => a.price - b.price);
    case 'price-desc': return matching.sort((a, b) => b.price - a.price);
    case 'name': return matching.sort((a, b) => collator.compare(a.name, b.name));
    default: return matching.sort((a, b) => Number(b.featured) - Number(a.featured));
  }
}
