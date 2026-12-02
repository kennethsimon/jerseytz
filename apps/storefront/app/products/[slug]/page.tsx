import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { ProductGrid } from '../../../components/products/ProductGrid';
import { PurchasePanel } from '../../../components/products/PurchasePanel';
import { serializeSafeJsonLd } from '@jerseytz/domain';
import { brands, formatPrice, jerseyTypes, products, type Product } from '../../../lib/catalogue';
import { readStoreCatalogue } from '../../../lib/local-catalogue';
import { readPublicStorefrontCms } from '../../../lib/local-cms';
import { productDescription, productTitle } from '../../../lib/product-details';
import { siteOrigin } from '../../../lib/support/metadata';
import '../../shop.css';
import '../../product.css';

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return products.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const [catalogue, cms] = await Promise.all([readStoreCatalogue(), readPublicStorefrontCms()]);
  const item = (catalogue?.products ?? products).find(product => product.slug === slug);
  if (!item) return {};
  const override = cms?.seo.overrides.find(o => o.entityType === 'product' && o.entityId === item.id);
  const title = override?.seoTitle || `${item.seoTitle || productTitle(item)} | JerseyTZ`;
  const description = override?.seoDescription || item.seoDescription || productDescription(item);
  const ogImg = override?.ogImage || item.images[0] || cms?.seo.defaultSocialImage;
  return {
    title,
    description,
    alternates: { canonical: `/products/${item.slug}` },
    openGraph: {
      title,
      description,
      type: 'website',
      ...(ogImg ? { images: [ogImg] } : {}),
    },
    ...(override?.noIndex ? { robots: { index: false, follow: true } } : {}),
  };
}

function relatedProducts(product: Product, inventory: Product[]) {
  function score(item: Product) {
    return (product.relatedIds?.includes(item.id) ? 32 : 0) +
      (product.club && item.club === product.club ? 16 : 0) +
      (product.league && item.league === product.league ? 8 : 0) +
      (item.brand === product.brand ? 2 : 0);
  }

  return inventory.filter(item => item.id !== product.id && item.category === product.category)
    .sort((a, b) => score(b) - score(a) || Math.abs(a.price - product.price) - Math.abs(b.price - product.price))
    .slice(0, 4);
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const catalogue = await readStoreCatalogue();
  const inventory = catalogue?.products ?? products;
  const alias = catalogue?.aliases[slug];
  if (alias && !inventory.some(item => item.slug === slug)) permanentRedirect('/products/' + alias);
  const product = inventory.find(item => item.slug === slug);
  if (!product) notFound();
  const brand = product.brandLabel ?? brands.find(([id]) => id === product.brand)?.[1];
  const category = product.category === 'national'
    ? { label: 'National Team Jerseys', href: '/shop/national-teams' }
    : product.category === 'retro'
      ? { label: 'Retro Jerseys', href: '/retro-jerseys' }
      : product.category === 'training'
        ? { label: 'Training Apparel', href: '/collections#training' }
        : { label: 'Club Jerseys', href: '/shop/club-jerseys' };
  const related = relatedProducts(product, inventory);
  const origin = siteOrigin();

  // Strictly factual Product & Breadcrumb structured data (never fabricates ratings, reviews or unverified stock)
  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: productDescription(product),
    ...(product.images[0] ? { image: origin ? `${origin}${product.images[0]}` : product.images[0] } : {}),
    ...(brand ? { brand: { '@type': 'Brand', name: brand } } : {}),
    offers: {
      '@type': 'Offer',
      priceCurrency: 'TZS',
      price: product.price,
    },
  };
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: origin ? `${origin}/` : '/' },
      { '@type': 'ListItem', position: 2, name: 'Shop', item: origin ? `${origin}/shop` : '/shop' },
      { '@type': 'ListItem', position: 3, name: category.label, item: origin ? `${origin}${category.href}` : category.href },
      { '@type': 'ListItem', position: 4, name: product.name },
    ],
  };

  return (
    <div className="shell pdp-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeSafeJsonLd(productJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeSafeJsonLd(breadcrumbJsonLd) }} />
      <nav className="shop-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link><ChevronRight size={12} aria-hidden="true" />
        <Link href="/shop">Shop</Link><ChevronRight size={12} aria-hidden="true" />
        <Link href={category.href}>{category.label}</Link><ChevronRight size={12} aria-hidden="true" />
        <span aria-current="page">{product.name}</span>
      </nav>
      <PurchasePanel key={product.id} product={product} />

      <section className="pdp-information" aria-labelledby="pdp-information">
        <div className="pdp-editorial">
          <h2 id="pdp-information">Product information</h2>
          {product.shortDescription && <p>{product.shortDescription}</p>}
          <p>{productDescription(product)}</p>
        </div>
        <div>
          <details className="pdp-details" open>
            <summary>Product details <ChevronDown size={17} /></summary>
            <dl className="pdp-specs">
              <div><dt>{product.club ? 'Club' : 'National team'}</dt><dd>{product.club ?? product.country}</dd></div>
              <div><dt>Season</dt><dd>{product.season}</dd></div>
              {brand && <div><dt>Brand</dt><dd>{brand}</dd></div>}
              <div><dt>Jersey type</dt><dd>{jerseyTypes.find(([key]) => key === product.jerseyType)?.[1]}</dd></div>
              {product.editions?.length ? <div><dt>Editions</dt><dd>{product.editions.map(edition => edition.label).join(', ')}</dd></div>
                : /^stadium\b/i.test(product.variant) && <div><dt>Edition</dt><dd>Stadium</dd></div>}
              {product.editionLabel && <div><dt>Jersey edition</dt><dd>{product.editionLabel}</dd></div>}
              {product.fit && <div><dt>Fit</dt><dd>{product.fit}</dd></div>}
              {product.code && <div><dt>Product code</dt><dd>{product.code}</dd></div>}
            </dl>
          </details>
          <details className="pdp-details">
            <summary>Material &amp; care <ChevronDown size={17} /></summary>
            <p>{product.materialAndCare ?? 'Verified fabric and care information is unavailable for this jersey.'}</p>
          </details>
          <details className="pdp-details">
            <summary>Delivery &amp; returns <ChevronDown size={17} /></summary>
            <p>Delivery options and charges for Dar es Salaam and other regions will be confirmed during checkout. Return terms are pending.</p>
          </details>
          {product.personalization && <details className="pdp-details">
            <summary>Personalization information <ChevronDown size={17} /></summary>
            <p>Custom printing adds a sample fee of {formatPrice(product.personalization.fee)} per jersey. Review the spelling and number before you add it to your bag.</p>
          </details>}
        </div>
      </section>

      {!!related.length && <section className="pdp-related" aria-labelledby="pdp-related">
        <div className="section-heading"><h2 id="pdp-related">You May Also Like</h2><Link href={category.href} className="text-link">Shop {category.label} <span aria-hidden="true">↗</span></Link></div>
        <ProductGrid products={related} />
      </section>}
    </div>
  );
}
