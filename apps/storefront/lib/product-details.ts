import { brands, jerseyTypes, leagues, type Product } from './catalogue';

export function productTitle(product: Product) {
  const type = jerseyTypes.find(([id]) => id === product.jerseyType)?.[1];
  return `${product.name} ${product.season} ${type} Jersey`;
}

export function productEdition(product: Product) {
  // Preserve the catalogue labels while omitting unverified authenticity wording in purchase details.
  return product.variant.replace(/^authentic\s+/i, '');
}

export function productDescription(product: Product) {
  if (product.editionLabel !== undefined && !product.description.startsWith('Explore the ')) return product.description;
  const brand = product.brandLabel ?? brands.find(([id]) => id === product.brand)?.[1];
  const league = product.leagueLabel ?? leagues.find(([id]) => id === product.league)?.[1];
  const collection = league ? `the ${league} collection` : product.club ? 'the club collection' : 'the national team collection';
  return `${product.name}’s ${brand ? `${brand} ` : ''}${product.jerseyType} shirt for ${product.season}, from ${collection}.`;
}
