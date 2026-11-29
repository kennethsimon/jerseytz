import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { brands, collections, products } from './catalogue';

import {
  brandImage, clubCrestImage, collectionImage, editorialHeroImage, heroImage, mobileEditorialHeroImage, mobileHeroImage, promoImage,
} from './image-paths';

export function availableImages() {
  return [
    heroImage, mobileHeroImage, editorialHeroImage, mobileEditorialHeroImage, promoImage,
    ...products.flatMap(({ images }) => images),
    ...new Set(products.flatMap(product => product.club ? [clubCrestImage(product.teamSlug)] : [])),
    ...collections.map(({ id }) => collectionImage(id)),
    ...brands.map(([id]) => brandImage(id)),
  ].filter(path => existsSync(join(process.cwd(), 'public', path)));
}
