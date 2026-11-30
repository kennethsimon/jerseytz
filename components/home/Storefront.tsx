'use client';

import { useStorefront } from '../layout/StorefrontContext';
import { ProductSection } from '../products/ProductGrid';
import { BrandShowcase, CollectionGrid, HeroCampaign, PromotionalBanner } from './Campaigns';

export function Storefront() {
  const { images, products, catalogue } = useStorefront();
  const nationalProducts = products.filter(product => product.category === 'national').slice(0,4);
  const clubProducts = products.filter(product => product.category === 'club').slice(0,4);

  return (
    <>
      <HeroCampaign images={images} />
      <p className="shell catalogue-note">Storefront preview · Sample prices in TZS</p>
      <ProductSection id="national" title="National Team Collection" href="/shop/national-teams" linkText="National team jerseys" products={nationalProducts} />
      <ProductSection id="clubs" title="Most Popular Jerseys" href="/shop/club-jerseys" linkText="Club jerseys" products={clubProducts} />
      <CollectionGrid images={images} managed={catalogue?.collections} />
      <BrandShowcase images={images} managed={catalogue?.brands} />
      <PromotionalBanner images={images} />
    </>
  );
}
