'use client';

import { defaultHomepageSections } from '@jerseytz/contracts';
import { useStorefront } from '../layout/StorefrontContext';
import { ProductSection } from '../products/ProductGrid';
import {
  BrandShowcase,
  CollectionGrid,
  FeaturedTeamsSection,
  FlashSaleSection,
  HeroCampaign,
  NewsletterSection,
  PromotionalBanner,
  StoreBenefitsSection,
} from './Campaigns';

export function Storefront() {
  const { images, products, catalogue, cms } = useStorefront();
  const sections = cms?.sections ?? defaultHomepageSections();

  return (
    <>
      {sections.map(section => {
        if (!section.visible) return null;

        switch (section.type) {
          case 'hero':
            return <HeroCampaign key={section.id} images={images} section={cms ? section : undefined} />;

          case 'catalogue-note':
            return <p key={section.id} className="shell catalogue-note">{section.text}</p>;

          case 'product-showcase': {
            let sectionProducts = products;
            if (section.selectionMode === 'category' && section.category) {
              sectionProducts = products.filter(p => p.category === section.category);
            } else if (section.selectionMode === 'manual') {
              sectionProducts = section.productIds.flatMap(id => products.filter(p => p.id === id));
            } else if (section.selectionMode === 'new-arrivals') {
              sectionProducts = [...products].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
            } else if (section.selectionMode === 'best-sellers') {
              const ranked = cms?.bestSellerProductIds ?? [];
              if (ranked.length > 0) {
                sectionProducts = [
                  ...ranked.flatMap(id => products.filter(p => p.id === id)),
                  ...products.filter(p => !ranked.includes(p.id)),
                ];
              } else if (section.productIds.length > 0) {
                sectionProducts = section.productIds.flatMap(id => products.filter(p => p.id === id));
              }
            }
            const shown = sectionProducts.slice(0, Math.max(1, section.maxItems));
            if (!shown.length) return null;
            return (
              <ProductSection
                key={section.id}
                id={section.id.replace(/^sec-/, '')}
                title={section.title}
                href={section.linkHref || '/shop'}
                linkText={section.linkLabel || 'View all'}
                products={shown}
              />
            );
          }

          case 'collections':
            return (
              <CollectionGrid
                key={section.id}
                images={images}
                managed={catalogue?.collections.length ? catalogue.collections : undefined}
                title={section.title}
                collectionIds={cms ? section.collectionIds : undefined}
              />
            );

          case 'brands':
            return (
              <BrandShowcase
                key={section.id}
                images={images}
                managed={catalogue?.brands}
                title={section.title}
                brandIds={cms ? section.brandIds : undefined}
              />
            );

          case 'promo-banner':
            return <PromotionalBanner key={section.id} images={images} section={cms ? section : undefined} />;

          case 'featured-teams':
            return (
              <FeaturedTeamsSection
                key={section.id}
                section={section}
                products={products}
                teams={catalogue?.teams}
                images={images}
              />
            );

          case 'flash-sale': {
            const sale = (cms?.activeFlashSales ?? []).find(f => f.id === section.flashSaleId) ?? cms?.activeFlashSales[0];
            if (!sale) return null;
            return (
              <FlashSaleSection
                key={section.id}
                sale={sale}
                products={products}
                titleOverride={section.titleOverride}
                showCountdown={section.showCountdown}
                buttonLabel={section.buttonLabel}
              />
            );
          }

          case 'store-benefits':
            return <StoreBenefitsSection key={section.id} section={section} />;

          case 'newsletter':
            return <NewsletterSection key={section.id} section={section} />;
        }
      })}
    </>
  );
}
