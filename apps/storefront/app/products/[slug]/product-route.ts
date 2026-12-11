import { cache } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import { products } from '../../../lib/catalogue';
import { readStoreCatalogue } from '../../../lib/local-catalogue';

export const readProductRoute = cache(async (slug: string) => {
  const catalogue = await readStoreCatalogue();
  const inventory = catalogue?.products ?? products;
  const product = inventory.find(item => item.slug === slug);
  if (!product) {
    const alias = catalogue?.aliases[slug];
    if (alias) permanentRedirect('/products/' + alias);
    notFound();
  }
  return { product, inventory };
});
