import { brands, collections, leagues, products, type Product } from './catalogue';
import { normalizeSearch, searchHref, searchProducts } from './search';

export type SearchLink = { label: string; href: string; id: string; flag?: string; club?: string };

export const curatedSearches = ['Barcelona', 'Real Madrid', 'Argentina', 'adidas', 'Home jerseys']
  .filter(query => searchProducts(products, query).length > 0);

export const selectedProducts = ['barcelona', 'argentina', 'real-madrid', 'germany']
  .flatMap(id => products.filter(product => product.id === id));

const featuredTeams = ['barcelona', 'argentina', 'real-madrid', 'germany'];
const collectionCategories = { clubs: 'club', national: 'national', retro: 'retro', lifestyle: 'training' } as const;

export function searchDiscovery(matches: readonly Product[], query: string) {
  const typed = Boolean(query);
  const inventory = typed ? matches : featuredTeams.flatMap(id => products.filter(product => product.teamSlug === id));
  const teams = [...new Map(inventory.map(product => [product.teamSlug, product])).values()].slice(0, 4)
    .map((product): SearchLink => ({
      id: product.teamSlug, label: product.club ?? product.country,
      href: product.club ? `/shop/club/${product.teamSlug}` : `/shop/national-teams?${new URLSearchParams({ team: product.teamSlug })}`,
      club: product.club ? product.teamSlug : undefined, flag: product.club ? undefined : product.teamSlug,
    }));

  return {
    teams,
    leagues: typed ? leagues.filter(([id]) => matches.some(product => product.league === id))
      .map(([id, label]): SearchLink => ({ id, label, href: `/shop/league/${id}` })).slice(0, 3) : [],
    brands: typed ? brands.filter(([id]) => matches.some(product => product.brand === id))
      .map(([id, label]): SearchLink => ({ id, label, href: `/shop/brand/${id}` })).slice(0, 3) : [],
    collections: collections.flatMap(collection => collection.href &&
      (typed ? matches : products).some(product => product.category === collectionCategories[collection.id])
      ? [{ id: collection.id, label: collection.title, href: collection.href }] : []),
    suggestions: (typed
      ? [...new Set(teams.map(team => team.label))].filter(term => normalizeSearch(term) !== normalizeSearch(query)).slice(0, 3)
      : curatedSearches).map((label): SearchLink => ({ id: normalizeSearch(label), label, href: searchHref(label) })),
  };
}
