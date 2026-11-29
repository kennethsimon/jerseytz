import { Heart } from 'lucide-react';
import { formatPrice, type Product } from '../../lib/catalogue';
import { productImage } from '../../lib/image-paths';
import { Photo } from '../shared/Photo';

type Props = {
  products: Product[];
  images: Set<string>;
  saved: string[];
  onToggle: (id: string) => void;
};

export function ProductGrid({ products, images, saved, onToggle }: Props) {
  return (
    <div className="product-grid">
      {products.map(product => {
        const image = productImage(product.id);
        const hasPhoto = images.has(image);
        const isSaved = saved.includes(product.id);
        return (
          <article className="product" key={product.id}>
            <div className={`product-image${hasPhoto ? '' : ' no-photo'}`}>
              <Photo src={hasPhoto ? image : undefined} alt={`${product.name} ${product.season} ${product.variant}, front view`} fill sizes="(max-width: 700px) 46vw, (max-width: 950px) 30vw, (max-width: 1500px) 23vw, 330px" fallback="Photo unavailable" />
              <button type="button" className="favorite" aria-label={`Save ${product.name}`} aria-pressed={isSaved} onClick={() => onToggle(product.id)}>
                <Heart size={19} fill={isSaved ? 'currentColor' : 'none'} />
              </button>
            </div>
            <div className="product-info">
              <h3>{product.name}</h3>
              <p>{product.season} · {product.variant}</p>
              <strong>{formatPrice(product.price)}</strong>
            </div>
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
        <a className="text-link" href={href}>{linkText}<span aria-hidden="true"> ↗</span></a>
      </div>
      <ProductGrid {...grid} />
    </section>
  );
}
