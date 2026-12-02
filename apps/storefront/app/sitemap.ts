import type { MetadataRoute } from 'next';
import { brands, leagues, products } from '../lib/catalogue';
import { readStoreCatalogue } from '../lib/local-catalogue';
import { resolveScope, scopedProducts } from '../lib/shop';
import { isSupportPage, siteOrigin, supportPages } from '../lib/support/metadata';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteOrigin();
  if (!origin) return [];
  const catalogue = await readStoreCatalogue();
  const publicBrands = catalogue?.brands.map(brand => [brand.slug, brand.name]) ?? brands;
  const paths = new Set(['/', '/shop']);
  for (const scope of [
    ['club-jerseys'],
    ['national-teams'],
    ...(catalogue?.leagues ?? leagues).map(([id]) => ['league', id]),
    ...publicBrands.map(([id]) => ['brand', id]),
  ]) {
    const route = resolveScope(scope, catalogue);
    if (route && scopedProducts(route, undefined, catalogue).length) paths.add(route.path);
  }
  for (const product of catalogue?.products ?? products) {
    paths.add(`/products/${product.slug}`);
    if (product.club) paths.add(`/shop/club/${product.teamSlug}`);
  }
  for (const collection of catalogue?.collections ?? [])
    if (collection.href) paths.add(collection.href);
  for (const page of Object.keys(supportPages)) {
    if (!isSupportPage(page)) continue;
    const scope =
      page === 'new-arrivals' || page === 'retro-jerseys' ? resolveScope([page]) : undefined;
    if (scope ? scopedProducts(scope, undefined, catalogue).length : !supportPages[page][2])
      paths.add(`/${page}`);
  }
  return Array.from(paths, path => ({ url: new URL(path, origin).href }));
}
