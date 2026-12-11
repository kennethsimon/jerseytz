import Link from 'next/link';
import { ChevronRight, Heart, Minus, Plus, ShoppingBag } from 'lucide-react';
import { formatPrice } from '../../lib/catalogue';
import { bagProduct, type BagItem } from '../../lib/bag';
import { useStorefront } from '../layout/StorefrontContext';
import { Photo } from '../shared/Photo';

export function ShoppingHeading({ title }: { title: string }) {
  return <header className="shopping-heading">
    <nav aria-label="Breadcrumb">
      <Link href="/">Home</Link><ChevronRight size={13} aria-hidden="true" /><span aria-current="page">{title}</span>
    </nav>
    <h1 id="shopping-title" tabIndex={-1}>{title}</h1>
  </header>;
}

export function ShoppingEmpty({ wishlist = false }: { wishlist?: boolean }) {
  const Icon = wishlist ? Heart : ShoppingBag;
  return <section className="shopping-empty">
    <Icon size={34} strokeWidth={1.5} aria-hidden="true" />
    <h2>{wishlist ? 'Save your favourites.' : 'Your bag is empty.'}</h2>
    <p>{wishlist ? "Keep the jerseys you love in one place and come back whenever you're ready." : 'Explore the catalogue to find your next jersey.'}</p>
    <Link className="shopping-primary" href="/shop">Explore Jerseys</Link>
    {!wishlist && <Link className="shopping-text" href="/wishlist">View Wishlist</Link>}
  </section>;
}

export function QuantityControl({ label, value, maximum, disabled = false, onChange }: {
  label: string; value: number; maximum: number; disabled?: boolean; onChange: (value: number) => void;
}) {
  return <div className="shopping-quantity" role="group" aria-label={label}>
    <button type="button" aria-label="Decrease quantity" disabled={disabled || value <= 1} onClick={() => onChange(value - 1)}><Minus size={16} aria-hidden="true" /></button>
    <output aria-label={label}>{value}</output>
    <button type="button" aria-label="Increase quantity" disabled={disabled || value >= maximum} onClick={() => onChange(value + 1)}><Plus size={16} aria-hidden="true" /></button>
  </div>;
}

export function BagPhoto({ item, onNavigate }: { item: BagItem; onNavigate?: () => void }) {
  const { images, products } = useStorefront();
  const src = item.image && images.has(item.image) ? item.image : bagProduct(item, products)?.images.find(path => images.has(path));
  return <Link href={`/products/${item.slug}`} className="shopping-photo" onNavigate={onNavigate}>
    <span className="shopping-sr-only">View {item.name}</span>
    <Photo src={src} alt="" fill sizes="(max-width: 600px) 96px, 160px" fallback="Photo unavailable" />
  </Link>;
}

export function PrintDetails({ item, includeFee = false }: { item: BagItem; includeFee?: boolean }) {
  const print = item.personalization;
  if (!print) return null;
  return <p className="shopping-print">
    {print.name} · No. {print.number}{includeFee && <span> · +{formatPrice(print.fee)} per jersey</span>}
  </p>;
}
