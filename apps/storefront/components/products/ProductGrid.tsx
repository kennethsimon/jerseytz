'use client';

import Link from 'next/link';
import { Heart } from 'lucide-react';
import { formatPrice, type Product } from '../../lib/catalogue';
import { useStorefront } from '../layout/StorefrontContext';
import { Photo } from '../shared/Photo';

type Props = { products: Product[]; sizes?: string; onProductLink?: () => void };
type GridProps = Props & { onRemove?: (product: Product) => void; renderAction?: (product: Product) => React.ReactNode };
const homeSizes = '(max-width: 700px) 46vw, (max-width: 1500px) 23vw, 330px';

export function WishlistButton({ product, className = 'favorite', showLabel = false }: { product: Product; className?: string; showLabel?: boolean }) {
  const { saved, toggleSaved } = useStorefront();
  const isSaved = saved.includes(product.id);

  return (
    <button type="button" className={className} aria-label={`Save ${product.name}`} aria-pressed={isSaved} onClick={() => toggleSaved(product.id)}>
      <Heart size={19} strokeWidth={1.65} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
      {showLabel && (isSaved ? 'Saved to wishlist' : 'Save to wishlist')}
    </button>
  );
}

export function ProductGrid({ products, sizes = homeSizes, onProductLink, onRemove, renderAction }: GridProps) {
  const { images } = useStorefront();

  return (
    <div className="product-grid">
      {products.map(product => {
        const image = product.images.find(path => images.has(path));
        const href = `/products/${product.slug}`;

        return (
          <article className="product" key={product.id}>
            <div className={`product-image${image ? '' : ' no-photo'}`}>
              <Link className="product-photo-link" href={href} aria-label={`View ${product.name}`} onNavigate={onProductLink}>
                <Photo src={image} alt={`${product.name} ${product.season} ${product.variant}, front view`} fill sizes={sizes} fallback="Photo unavailable" />
              </Link>
              {onRemove ? <button className="favorite" type="button" aria-label={`Remove ${product.name} from wishlist`} onClick={() => onRemove(product)}>
                <Heart size={19} strokeWidth={1.65} fill="currentColor" aria-hidden="true" />
              </button> : <WishlistButton product={product} />}
            </div>
            <div className="product-info">
              <h3><Link href={href} onNavigate={onProductLink}>{product.name}</Link></h3>
              <p>{product.season} · {product.variant}</p>
              <strong>{formatPrice(product.price)}</strong>
            </div>
            {renderAction?.(product)}
          </article>
        );
      })}
    </div>
  );
}

export function ProductSection({ id, title, href, linkText, ...grid }: Props & { id: string; title: string; href: string; linkText: string }) {
  return (
    <section className="shell section" id={id} aria-labelledby={`${id}-heading`}>
      <div className="section-heading">
        <h2 id={`${id}-heading`}>{title}</h2>
        <Link className="text-link" href={href}>{linkText}<span aria-hidden="true"> ↗</span></Link>
      </div>
      <ProductGrid {...grid} />
    </section>
  );
}
