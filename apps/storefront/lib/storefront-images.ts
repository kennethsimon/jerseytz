import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { PublishedCatalogue } from '../../admin/lib/catalogue/public';
import { brands, collections, products } from './catalogue';

import {
  brandImage, clubCrestImages, collectionImage, editorialHeroImage, heroImage, mobileEditorialHeroImage, mobileHeroImage, promoImage,
} from './image-paths';

export function availableImages(catalogue?: PublishedCatalogue) {
  return [
    heroImage, mobileHeroImage, editorialHeroImage, mobileEditorialHeroImage, promoImage,
    ...(catalogue?.products ?? products).flatMap(product => [
      ...product.images,
      ...(product.gallery ?? []).map(photo => photo.src),
      ...(product.editions ?? []).flatMap(edition => (edition.images ?? []).map(photo => photo.src)),
    ]),
    ...new Set((catalogue?.products ?? products).flatMap(product => product.club ? clubCrestImages(product.teamSlug) : [])),
    ...collections.map(({ id }) => collectionImage(id)),
    ...brands.map(([id]) => brandImage(id)),
    ...(catalogue?.brands.flatMap(brand => brand.image ? [brand.image] : []) ?? []),
    ...(catalogue?.teams.flatMap(team => team.image ? [team.image] : []) ?? []),
    ...(catalogue?.collections.flatMap(collection => collection.cover ? [collection.cover] : []) ?? []),
  ].filter(path => path.startsWith('/catalogue-media/') || existsSync(join(process.cwd(), 'public', path)));
}
