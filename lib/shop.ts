import { brands, categories, jerseyTypes, leagues, products, sizes, type Product } from './catalogue';

export const sortOptions = [
  ['featured', 'Featured'], ['newest', 'Newest'], ['price-asc', 'Price: low to high'],
  ['price-desc', 'Price: high to low'], ['name', 'Name: A–Z'],
] as const;

type Discovery = { label: string; href: string };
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
  discovery: 'main' | 'clubs' | 'national';
};

const root: Scope = {
  title: 'All Jerseys', description: 'Explore club and national team football jerseys in the JerseyTZ catalogue.',
  path: '/shop', discovery: 'main',
};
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
  'retro-jerseys': { title: 'Retro & Classic Jerseys', description: 'Revisit the kits and colours that shaped the game.', path: '/shop/retro-jerseys', category: 'retro', discovery: 'main' },
  'new-arrivals': { title: 'New Arrivals', description: 'Explore jerseys from the latest season in the JerseyTZ catalogue.', path: '/shop/new-arrivals', newest: true, discovery: 'main' },
  collections: { title: 'Collections', description: 'Explore jerseys by club, country or era and find the colours you wear.', path: '/shop/collections', discovery: 'main' },
};

export function resolveScope(segments: string[] = []): Scope | undefined {
  if (segments.length === 0) return root;
  const [type, slug] = segments;
  if (segments.length === 1) return Object.hasOwn(sections, type) ? sections[type] : undefined;
  if (segments.length !== 2) return undefined;

  if (type === 'league') {
    const league = leagues.find(([id]) => id === slug);
    if (league) return { ...clubScope, title: `${league[1]} Jerseys`, description: `Explore club jerseys from the ${league[1]}.`, path: `/shop/league/${slug}`, section: 'Club Jerseys', league: league[0] };
  }
  if (type === 'club') {
    const product = products.find(item => item.teamSlug === slug && item.club);
    if (product?.club) return { ...clubScope, title: `${product.club} Jerseys`, description: `Discover ${product.club} jerseys in the JerseyTZ catalogue.`, path: `/shop/club/${slug}`, section: 'Club Jerseys', club: product.teamSlug };
  }
  if (type === 'brand') {
    const brand = brands.find(([id]) => id === slug);
    if (brand) return { ...root, title: `${brand[1]} Jerseys`, description: `Explore football jerseys by ${brand[1]} in the JerseyTZ catalogue.`, path: `/shop/brand/${slug}`, brand: brand[0] };
  }
}

const collator = new Intl.Collator('en', { numeric: true });

function newestFirst(a: Product, b: Product) {
  if (a.createdAt && b.createdAt) return b.createdAt.localeCompare(a.createdAt);
  return collator.compare(b.season, a.season);
}

export function scopedProducts(scope: Scope) {
  const latest = [...products].sort(newestFirst)[0]?.season;
  return products.filter(product =>
    (!scope.category || product.category === scope.category) &&
    (!scope.league || product.league === scope.league) &&
    (!scope.club || product.teamSlug === scope.club) &&
    (!scope.brand || product.brand === scope.brand) &&
    (!scope.newest || product.season === latest),
  );
}

export const filterLabels = {
  category: 'Category', league: 'League', team: 'Club or national team', size: 'Size',
  brand: 'Brand', season: 'Season', type: 'Jersey type',
} as const;
export type Filter = keyof typeof filterLabels;
export type FilterOptions = Record<Filter, readonly Option[]>;
export type Filters = Record<Filter, string[]>;

export function teamOptions(items: Product[]) {
  return [...new Map(items.map(product => [product.teamSlug, product.club ?? product.country]))];
}

export function filterOptions(scope: Scope): FilterOptions {
  return {
    category: categories, league: leagues,
    team: teamOptions(scopedProducts(scope)),
    size: sizes.map(size => [size, size]),
    brand: brands,
    season: [...new Set(products.map(product => product.season))].sort((a, b) => collator.compare(b, a)).map(season => [season, season]),
    type: jerseyTypes,
  };
}

export function discoveryLinks(scope: Scope): Discovery[] {
  if (scope.discovery === 'clubs') return [
    { label: 'All clubs', href: clubScope.path },
    ...leagues.map(([id, label]) => ({ label, href: `/shop/league/${id}` })),
  ];
  if (scope.discovery === 'national') return [
    { label: 'All nations', href: nationalScope.path },
    ...teamOptions(scopedProducts(nationalScope)).map(([value, label]) => ({ label, href: `${nationalScope.path}?team=${value}` })),
  ];
  return [
    { label: 'All jerseys', href: root.path },
    ...Object.values(sections).map(section => ({ label: section.title, href: section.path })),
    { label: 'Training apparel', href: '/shop/collections?category=training' },
  ];
}

type ShopParams = Pick<URLSearchParams, 'get' | 'getAll'>;

function readPrice(params: ShopParams, key: string) {
  const value = params.get(key);
  if (!value || !/^\d+$/.test(value)) return undefined;
  const amount = Number(value);
  return Number.isSafeInteger(amount) ? amount : undefined;
}

export function readSelections(params: ShopParams, options: FilterOptions) {
  const filters = Object.fromEntries(
    (Object.keys(options) as Filter[]).map(key => {
      const valid = new Set(options[key].map(([value]) => value));
      return [key, [...new Set(params.getAll(key))].filter(value => valid.has(value))];
    }),
  ) as Filters;

  return {
    filters, min: readPrice(params, 'min'), max: readPrice(params, 'max'),
    sort: sortOptions.find(([value]) => value === params.get('sort'))?.[0] ?? 'featured',
    query: params.get('q')?.trim().slice(0, 120) ?? '',
    page: Math.max(1, Math.min(1000, readPrice(params, 'page') ?? 1)),
  };
}

export function matchingProducts(items: Product[], query: string) {
  const words = query.toLocaleLowerCase('en').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return items;

  return items.filter(product => {
    const league = leagues.find(([id]) => id === product.league)?.[1];
    const brand = brands.find(([id]) => id === product.brand)?.[1];
    const category = categories.find(([id]) => id === product.category)?.[1];
    const terms = [product.name, product.club, product.country, league, brand, category, product.season, product.variant].join(' ').toLocaleLowerCase('en');
    return words.every(word => terms.includes(word));
  });
}

export function selectProducts(items: Product[], { filters, min, max, sort, query }: ReturnType<typeof readSelections>) {
  const includes = (key: Filter, value: string | null) => !filters[key].length || (value !== null && filters[key].includes(value));
  const matching = matchingProducts(items, query).filter(product =>
    includes('category', product.category) && includes('league', product.league) && includes('team', product.teamSlug) &&
    (!filters.size.length || product.availableSizes.some(size => filters.size.includes(size))) &&
    includes('brand', product.brand) && includes('season', product.season) && includes('type', product.jerseyType) &&
    (min === undefined || product.price >= min) && (max === undefined || product.price <= max),
  );

  switch (sort) {
    case 'newest': return matching.sort(newestFirst);
    case 'price-asc': return matching.sort((a, b) => a.price - b.price);
    case 'price-desc': return matching.sort((a, b) => b.price - a.price);
    case 'name': return matching.sort((a, b) => collator.compare(a.name, b.name));
    default: return matching.sort((a, b) => Number(b.featured) - Number(a.featured));
  }
}
