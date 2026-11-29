'use client';

import { products } from '../../lib/catalogue';
import { useStorefront } from '../layout/StorefrontContext';
import { ProductSection } from '../products/ProductGrid';
import { BrandShowcase, CollectionGrid, HeroCampaign, PromotionalBanner } from './Campaigns';

const nationalProducts = products.filter(product => product.category === 'national');
const clubProducts = products.filter(product => product.category === 'club');

export function Storefront() {
  const { images } = useStorefront();

  return (
    <>
      <HeroCampaign images={images} />
      <p className="shell catalogue-note">Storefront preview · Sample prices in TZS</p>
      <ProductSection id="national" title="National Team Collection" href="/shop/national-teams" linkText="National team jerseys" products={nationalProducts} />
      <ProductSection id="clubs" title="Most Popular Jerseys" href="/shop/club-jerseys" linkText="Club jerseys" products={clubProducts} />
      <CollectionGrid images={images} />
      <BrandShowcase images={images} />
      <PromotionalBanner images={images} />
    </>
  );
}
