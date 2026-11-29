import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { brands, collections, products } from './catalogue';

import {
  brandImage, collectionImage, editorialHeroImage, heroImage, mobileEditorialHeroImage, mobileHeroImage, productImage, promoImage,
} from './image-paths';

export function availableImages() {
  return [
    heroImage, mobileHeroImage, editorialHeroImage, mobileEditorialHeroImage, promoImage,
    ...products.map(({ id }) => productImage(id)),
    ...collections.map(({ id }) => collectionImage(id)),
    ...brands.map(([id]) => brandImage(id)),
  ].filter(path => existsSync(join(process.cwd(), 'public', path)));
}
