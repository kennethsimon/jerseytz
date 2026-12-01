'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import Image, { getImageProps, type StaticImageData } from 'next/image';
import clubPhoto from '../../public/images/storefront/clubs.webp';
import nationalPhoto from '../../public/images/storefront/national.webp';
import retroPhoto from '../../public/images/storefront/retro.webp';
import lifestylePhoto from '../../public/images/storefront/lifestyle.webp';
import campaignPhoto from '../../public/images/storefront/promo.webp';
import type { PublishedCatalogue } from '../../../admin/lib/catalogue/public';
import type { FlashSale } from '../../../admin/lib/marketing/model';
import type { HomepageSection } from '../../../admin/lib/storefront/model';
import { brands, collections, type Collection, type Product } from '../../lib/catalogue';
import {
  brandImage, collectionImage, editorialHeroImage, heroImage, mobileEditorialHeroImage, mobileHeroImage, promoImage,
} from '../../lib/image-paths';
import { ProductGrid } from '../products/ProductGrid';
import { Photo } from '../shared/Photo';

const collectionPhotos: Record<Collection['id'], StaticImageData> = {
  clubs: clubPhoto,
  national: nationalPhoto,
  retro: retroPhoto,
  lifestyle: lifestylePhoto,
};

export function HeroCampaign({
  images,
  section,
}: {
  images: ReadonlySet<string>;
  section?: Extract<HomepageSection, { type: 'hero' }>;
}) {
  const hasEditorial = images.has(editorialHeroImage);
  const desktopSrc = section?.desktopImage && images.has(section.desktopImage)
    ? section.desktopImage
    : (hasEditorial ? editorialHeroImage : heroImage);
  const mobileSrc = section?.mobileImage && images.has(section.mobileImage)
    ? section.mobileImage
    : (hasEditorial ? mobileEditorialHeroImage : mobileHeroImage);
  const alt = section?.alt || (hasEditorial
    ? 'Galatasaray supporters wearing red and orange striped jerseys on a city street'
    : 'A footballer in an orange number 10 jersey lining up a shot on goal');
  const mobileSrcSet = mobileSrc.startsWith('/images/') && images.has(mobileSrc) ? getImageProps({
    src: mobileSrc, alt, fill: true, sizes: '100vw',
  }).props.srcSet : undefined;

  const headline = section?.headline || 'Own the Glory.';
  const description = section !== undefined ? section.description : 'Your club. Your colours. Your story.';
  const primaryLabel = section?.primaryLabel || 'Shop Collections';
  const primaryHref = section?.primaryHref || '/collections';

  return (
    <section className="hero shell" aria-labelledby="hero-title">
      {images.has(desktopSrc) && (
        <picture>
          {mobileSrcSet && <source media="(max-width: 700px)" srcSet={mobileSrcSet} sizes="100vw" />}
          <Photo
            src={desktopSrc}
            alt={alt}
            fill
            fetchPriority="high"
            loading="eager"
            sizes="(max-width: 700px) 100vw, (max-width: 1530px) 94vw, 1440px"
            style={section?.focalPoint ? { objectPosition: `${section.focalPoint.x}% ${section.focalPoint.y}%` } : undefined}
          />
        </picture>
      )}
      <div className="hero-content" style={section?.align === 'center' ? { marginInline: 'auto', textAlign: 'center', alignItems: 'center' } : undefined}>
        {section?.eyebrow && <p style={{ textTransform: 'uppercase', letterSpacing: '0.1em', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>{section.eyebrow}</p>}
        <h1 id="hero-title">{headline}</h1>
        {description && <p>{description}</p>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {primaryLabel && <Link className="pill" href={primaryHref}>{primaryLabel} <ArrowRight size={16} /></Link>}
          {section?.secondaryLabel && section.secondaryHref && (
            <Link className="pill" href={section.secondaryHref} style={{ background: 'transparent', color: '#fff', border: '1px solid #fff' }}>
              {section.secondaryLabel}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

export function CollectionGrid({
  images,
  managed,
  title = 'Popular Collections',
  collectionIds,
}: {
  images: ReadonlySet<string>;
  managed?: PublishedCatalogue['collections'];
  title?: string;
  collectionIds?: readonly string[];
}) {
  const baseItems = managed?.map(row => ({ ...row, title: row.name })) ?? collections.map(row => ({ ...row, cover: undefined }));
  const items = collectionIds?.length
    ? collectionIds.flatMap(id => baseItems.filter(c => c.id === id))
    : baseItems;
  if (!items.length) return null;

  return (
    <section className="shell section" id="collections" aria-labelledby="collection-heading">
      <div className="section-heading"><h2 id="collection-heading">{title}</h2></div>
      <div className="collection-grid">
        {items.map(collection => {
          const preview = collectionImage(collection.id);
          const src = collection.cover && !collection.cover.startsWith('/images/storefront/') && images.has(collection.cover) ? collection.cover :
            images.has(preview) ? preview : collection.cover && images.has(collection.cover) ? collection.cover : collectionPhotos[collection.id as Collection['id']];
          return (
            <article id={collection.id === 'retro' ? 'retro' : undefined} key={collection.id} className="collection has-photo">
              {src && <Photo src={src} alt="" fill sizes="(max-width: 600px) 92vw, (max-width: 1500px) 47vw, 700px" />}
              <div className="collection-copy">
                <h3>{collection.title}</h3>
                <p>{collection.description}</p>
                {collection.href
                  ? <Link className="pill" href={collection.href} aria-label={`Explore ${collection.title}`}>Explore <ArrowRight size={15} /></Link>
                  : <span className="collection-status">Coming soon</span>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function BrandShowcase({
  images,
  managed,
  title = 'Shop by Apparel Brand',
  brandIds,
}: {
  images: ReadonlySet<string>;
  managed?: PublishedCatalogue['brands'];
  title?: string;
  brandIds?: readonly string[];
}) {
  const baseItems = managed?.filter(brand => brand.visible).map(brand => ({ id: brand.slug, label: brand.name, image: brand.image }))
    ?? brands.map(([id, label]) => ({ id, label, image: brandImage(id) }));
  const items = brandIds?.length
    ? brandIds.flatMap(id => baseItems.filter(b => b.id === id))
    : baseItems;
  if (!items.length) return null;

  return (
    <section className="shell section brands" aria-labelledby="brands-heading">
      <h2 id="brands-heading">{title}</h2>
      <div className="brand-grid">
        {items.map(({ id, label, image: src }) => (
          <Link key={id} href={`/shop/brand/${id}`} aria-label={`Browse ${label}`}>
            {src && images.has(src) ? <Image unoptimized src={src} width={88} height={40} alt={label} /> : label}
          </Link>
        ))}
      </div>
    </section>
  );
}

export function PromotionalBanner({
  images,
  section,
}: {
  images: ReadonlySet<string>;
  section?: Extract<HomepageSection, { type: 'promo-banner' }>;
}) {
  const hasPreview = images.has(promoImage);
  const customSrc = section?.desktopImage && images.has(section.desktopImage) ? section.desktopImage : undefined;
  const alt = section?.alt || (hasPreview
    ? 'A studio display of national team football jerseys in rows'
    : 'Argentina national team jerseys on display at the National Historical Museum');
  const headline = section?.headline ?? 'The Game\nNever Stops.';
  const description = section !== undefined ? section.description : 'Find your colours for matchday and beyond.';
  const buttonLabel = section?.buttonLabel || 'Shop National Teams';
  const buttonHref = section?.buttonHref || '/shop/national-teams';

  return (
    <section className="shell campaign has-photo" aria-labelledby="campaign-heading">
      <div className="campaign-copy">
        {section?.eyebrow && <p style={{ textTransform: 'uppercase', letterSpacing: '0.08em', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>{section.eyebrow}</p>}
        <h2 id="campaign-heading" style={{ whiteSpace: 'pre-line' }}>{headline}</h2>
        {description && <p>{description}</p>}
        {buttonLabel && <Link className="pill" href={buttonHref}>{buttonLabel} <ArrowRight size={16} /></Link>}
      </div>
      <div className="campaign-photo">
        <Photo src={customSrc ?? (hasPreview ? promoImage : campaignPhoto)} alt={alt} fill sizes="(max-width: 700px) 92vw, (max-width: 1500px) 55vw, 840px" />
      </div>
    </section>
  );
}

export function FlashSaleSection({
  sale,
  products,
  titleOverride,
  showCountdown,
  buttonLabel,
}: {
  sale: FlashSale;
  products: Product[];
  titleOverride?: string;
  showCountdown?: boolean;
  buttonLabel?: string;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const endMs = Date.parse(sale.endAt);
  const startMs = Date.parse(sale.startAt);
  if (Number.isNaN(endMs) || nowMs >= endMs || nowMs < startMs) {
    // Expired or not yet active: stop displaying immediately without restarting
    return null;
  }
  const diff = Math.max(0, endMs - nowMs);
  const hrs = Math.floor(diff / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  const secs = Math.floor((diff % 60_000) / 1000);

  const eligible = products.filter(p => sale.productIds.includes(p.id)).slice(0, 4);

  return (
    <section className="shell section" aria-label={titleOverride || sale.title}>
      <div className="section-heading" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div>
          <p style={{ margin: '0 0 4px', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--red, #c81e1e)' }}>
            Limited-Time Promotion
          </p>
          <h2 style={{ margin: 0 }}>{titleOverride || sale.title}</h2>
          {sale.description && <p style={{ margin: '4px 0 0', color: '#626262' }}>{sale.description}</p>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {(showCountdown ?? sale.showCountdown) && (
            <span aria-live="off" style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800, fontSize: 15, padding: '6px 12px', background: '#f5f5f5', border: '1px solid #e5e5e5' }}>
              Ends in {String(hrs).padStart(2, '0')}h {String(mins).padStart(2, '0')}m {String(secs).padStart(2, '0')}s
            </span>
          )}
          <Link className="text-link" href={sale.destinationUrl || '/shop'}>
            {buttonLabel || 'Shop Sale'} <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>
      {eligible.length > 0 && <ProductGrid products={eligible} />}
    </section>
  );
}

export function FeaturedTeamsSection({
  section,
  products,
  teams,
  images,
}: {
  section: Extract<HomepageSection, { type: 'featured-teams' }>;
  products: Product[];
  teams?: PublishedCatalogue['teams'];
  images: ReadonlySet<string>;
}) {
  const uniqueTeams = [...new Map(
    products
      .filter(p => (section.teamType === 'club' ? !!p.club : !p.club))
      .map(p => [p.teamSlug, { slug: p.teamSlug, name: p.club ?? p.country }]),
  ).values()];

  const shown = section.teamIds.length
    ? section.teamIds.flatMap(id => uniqueTeams.filter(t => t.slug === id))
    : uniqueTeams.slice(0, 8);
  if (!shown.length) return null;

  return (
    <section className="shell section" aria-label={section.title}>
      <div className="section-heading">
        <h2>{section.title}</h2>
        {section.linkLabel && <Link className="text-link" href={section.linkHref || '/shop'}>{section.linkLabel} <span aria-hidden="true">↗</span></Link>}
      </div>
      <div className="brand-grid">
        {shown.map(t => {
          const mediaImg = teams?.find(tm => tm.slug === t.slug)?.image ?? `/images/catalogue/${t.slug}.webp`;
          const href = section.teamType === 'club' ? `/shop/club/${t.slug}` : `/shop/national-teams`;
          return (
            <Link key={t.slug} href={href} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', fontWeight: 700 }}>
              {mediaImg && images.has(mediaImg) && <Image unoptimized src={mediaImg} width={28} height={28} alt="" />}
              <span>{t.name}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function StoreBenefitsSection({ section }: { section: Extract<HomepageSection, { type: 'store-benefits' }> }) {
  if (!section.items.length) return null;
  return (
    <section className="shell section" aria-label={section.title} style={{ borderTop: '1px solid var(--line, #e5e5e5)', paddingTop: 28 }}>
      <div className="section-heading"><h2>{section.title}</h2></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20 }}>
        {section.items.map(item => (
          <div key={item.id} style={{ padding: 18, background: 'var(--surface, #f7f7f7)' }}>
            <h3 style={{ fontSize: 16, fontWeight: 750, margin: '0 0 6px' }}>{item.title}</h3>
            <p style={{ margin: 0, fontSize: 14, color: '#52525b', lineHeight: 1.5 }}>{item.description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function NewsletterSection({ section }: { section: Extract<HomepageSection, { type: 'newsletter' }> }) {
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setStatus(null);
    if (!consent) {
      setStatus({ text: 'Please check the consent box to subscribe to marketing updates.', error: true });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, explicitConsent: consent, source: 'homepage-newsletter' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus({ text: data.error || 'Unable to subscribe right now.', error: true });
      } else {
        setStatus({ text: data.message || 'Subscription recorded.' });
        setEmail('');
        setConsent(false);
      }
    } catch {
      setStatus({ text: 'Network error while submitting subscription.', error: true });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="shell section" aria-label={section.headline}>
      <div style={{ background: 'var(--surface, #f6f6f6)', padding: 'clamp(22px, 4vw, 42px)', display: 'grid', gap: 14, maxWidth: 760 }}>
        <h2 style={{ margin: 0, fontSize: 'clamp(24px, 3vw, 34px)', fontWeight: 820, letterSpacing: '-0.03em' }}>{section.headline}</h2>
        {section.description && <p style={{ margin: 0, color: '#52525b' }}>{section.description}</p>}
        <form onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Enter your email address"
              aria-label="Email address"
              style={{ flex: '1 1 240px', minHeight: 44, padding: '0 14px', border: '1px solid #d4d4d8', background: '#fff', fontSize: 15 }}
            />
            <button type="submit" className="shopping-primary" disabled={submitting} style={{ minHeight: 44 }}>
              {submitting ? 'Saving…' : section.buttonLabel || 'Subscribe'}
            </button>
          </div>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: '#52525b', cursor: 'pointer' }}>
            <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} style={{ marginTop: 3 }} />
            <span>{section.consentText}</span>
          </label>
          {status && (
            <p role={status.error ? 'alert' : 'status'} style={{ margin: 0, fontSize: 13, color: status.error ? '#b91c1c' : '#15803d', fontWeight: 600 }}>
              {status.text}
            </p>
          )}
        </form>
      </div>
    </section>
  );
}
