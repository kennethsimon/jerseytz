import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { WishlistButton } from '../../../components/products/ProductGrid';
import { Photo } from '../../../components/shared/Photo';
import { brands, formatPrice, leagues, products } from '../../../lib/catalogue';
import { availableImages } from '../../../lib/storefront-images';
import '../../shop.css';

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return products.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const item = products.find(product => product.slug === slug);
  return item ? { title: `${item.name} ${item.season} | JerseyTZ`, description: item.description } : {};
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const product = products.find(item => item.slug === slug);
  if (!product) notFound();
  const installed = new Set(availableImages());
  const image = product.images.find(path => installed.has(path));
  const league = leagues.find(([id]) => id === product.league);
  const brand = brands.find(([id]) => id === product.brand);
  const category = product.category === 'national'
    ? { label: 'National Team Jerseys', href: '/shop/national-teams' }
    : { label: 'Club Jerseys', href: '/shop/club-jerseys' };

  return (
    <div className="shell shop-page">
      <nav className="shop-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link><ChevronRight size={12} aria-hidden="true" />
        <Link href="/shop">Shop</Link><ChevronRight size={12} aria-hidden="true" />
        <Link href={category.href}>{category.label}</Link><ChevronRight size={12} aria-hidden="true" />
        <span aria-current="page">{product.name}</span>
      </nav>
      <article className="product-preview">
        <div className="product-image">
          <Photo src={image} alt={`${product.name} ${product.season} ${product.variant}, front view`} fill sizes="(max-width: 720px) 92vw, 47vw" fallback="Photo unavailable" loading="eager" />
        </div>
        <div className="product-preview-copy">
          {brand && <Link className="text-link" href={`/shop/brand/${brand[0]}`}>{brand[1]}</Link>}
          <h1>{product.name}</h1>
          <p>{product.season} · {product.variant}</p>
          <strong className="product-preview-price">{formatPrice(product.price)}</strong>
          <p>{product.description}</p>
          <WishlistButton product={product} className="shop-outline product-preview-wishlist" showLabel />
          <p className="shop-preview">Product preview · Sample price · Stock unverified</p>
          <div className="product-preview-links">
            {product.club && <Link className="text-link" href={`/shop/club/${product.teamSlug}`}>Shop {product.club} <ArrowRight size={15} aria-hidden="true" /></Link>}
            {league && <Link className="text-link" href={`/shop/league/${league[0]}`}>Shop {league[1]} <ArrowRight size={15} aria-hidden="true" /></Link>}
            <Link className="text-link" href={category.href}>View {category.label} <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
        </div>
      </article>
    </div>
  );
}
