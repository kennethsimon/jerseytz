import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { brands, collections, products } from './catalogue';

import {
  brandImage, clubCrestImages, collectionImage, editorialHeroImage, heroImage, mobileEditorialHeroImage, mobileHeroImage, promoImage,
} from './image-paths';

export function availableImages() {
  return [
    heroImage, mobileHeroImage, editorialHeroImage, mobileEditorialHeroImage, promoImage,
    ...products.flatMap(product => [
      ...product.images,
      ...(product.gallery ?? []).map(photo => photo.src),
      ...(product.editions ?? []).flatMap(edition => (edition.images ?? []).map(photo => photo.src)),
    ]),
    ...new Set(products.flatMap(product => product.club ? clubCrestImages(product.teamSlug) : [])),
    ...collections.map(({ id }) => collectionImage(id)),
    ...brands.map(([id]) => brandImage(id)),
  ].filter(path => existsSync(join(process.cwd(), 'public', path)));
}
