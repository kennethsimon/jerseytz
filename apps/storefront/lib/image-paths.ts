export const heroImage = '/images/campaign/hero.webp';
export const mobileHeroImage = '/images/campaign/hero-mobile.webp';
export const editorialHeroImage = '/images/campaign/hero-editorial.webp';
export const mobileEditorialHeroImage = '/images/campaign/hero-editorial-mobile.webp';
export const promoImage = '/images/campaign/promo.webp';
export const productImage = (id: string) => `/images/products/${id}.webp`;
export const collectionImage = (id: string) => `/images/collections/${id}.webp`;
export const brandImage = (id: string) => `/images/brands/${id}.svg`;
export const clubCrestImages = (slug: string) =>
  ['svg', 'png', 'webp'].map(format => `/images/catalogue/clubs/${slug}.${format}`);
