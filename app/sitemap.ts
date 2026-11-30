import type { MetadataRoute } from 'next';
import { brands, leagues, products } from '../lib/catalogue';
import { resolveScope, scopedProducts } from '../lib/shop';
import { isSupportPage, siteOrigin, supportPages } from '../lib/support/metadata';

export const revalidate = 3600;

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin();
  if (!origin) return [];
  const paths = new Set(['/', '/shop']);
  for (const scope of [['club-jerseys'], ['national-teams'], ...leagues.map(([id]) => ['league', id]), ...brands.map(([id]) => ['brand', id])]) {
    const route = resolveScope(scope);
    if (route && scopedProducts(route).length) paths.add(route.path);
  }
  for (const product of products) {
    paths.add(`/products/${product.slug}`);
    if (product.club) paths.add(`/shop/club/${product.teamSlug}`);
  }
  for (const page of Object.keys(supportPages)) {
    if (!isSupportPage(page)) continue;
    const scope = page === 'new-arrivals' || page === 'retro-jerseys' ? resolveScope([page]) : undefined;
    if (scope ? scopedProducts(scope).length : !supportPages[page][2]) paths.add(`/${page}`);
  }
  return Array.from(paths, path => ({ url: new URL(path, origin).href }));
}
