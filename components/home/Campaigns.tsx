import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import Image, { getImageProps, type StaticImageData } from 'next/image';
import clubPhoto from '../../public/images/storefront/clubs.webp';
import nationalPhoto from '../../public/images/storefront/national.webp';
import retroPhoto from '../../public/images/storefront/retro.webp';
import lifestylePhoto from '../../public/images/storefront/lifestyle.webp';
import campaignPhoto from '../../public/images/storefront/promo.webp';
import { brands, collections, type Collection } from '../../lib/catalogue';
import {
  brandImage, collectionImage, editorialHeroImage, heroImage, mobileEditorialHeroImage, mobileHeroImage, promoImage,
} from '../../lib/image-paths';
import { Photo } from '../shared/Photo';

const collectionPhotos: Record<Collection['id'], StaticImageData> = {
  clubs: clubPhoto,
  national: nationalPhoto,
  retro: retroPhoto,
  lifestyle: lifestylePhoto,
};

export function HeroCampaign({ images }: { images: ReadonlySet<string> }) {
  const hasEditorial = images.has(editorialHeroImage);
  const desktopSrc = hasEditorial ? editorialHeroImage : heroImage;
  const mobileSrc = hasEditorial ? mobileEditorialHeroImage : mobileHeroImage;
  const alt = hasEditorial
    ? 'Galatasaray supporters wearing red and orange striped jerseys on a city street'
    : 'A footballer in an orange number 10 jersey lining up a shot on goal';
  const mobileSrcSet = images.has(mobileSrc) ? getImageProps({
    src: mobileSrc, alt, fill: true, sizes: '100vw',
  }).props.srcSet : undefined;

  return (
    <section className="hero shell" aria-labelledby="hero-title">
      {images.has(desktopSrc) && (
        <picture>
          {mobileSrcSet && <source media="(max-width: 700px)" srcSet={mobileSrcSet} sizes="100vw" />}
          <Photo src={desktopSrc} alt={alt} fill fetchPriority="high" loading="eager" sizes="(max-width: 700px) 100vw, (max-width: 1530px) 94vw, 1440px" />
        </picture>
      )}
      <div className="hero-content">
        <h1 id="hero-title">Own the Glory.</h1>
        <p>Your club. Your colours. Your story.</p>
        <Link className="pill" href="/shop/collections">Shop Collections <ArrowRight size={16} /></Link>
      </div>
    </section>
  );
}

export function CollectionGrid({ images }: { images: ReadonlySet<string> }) {
  return (
    <section className="shell section" id="collections" aria-labelledby="collection-heading">
      <div className="section-heading"><h2 id="collection-heading">Popular Collections</h2></div>
      <div className="collection-grid">
        {collections.map(collection => {
          const preview = collectionImage(collection.id);
          const src = images.has(preview) ? preview : collectionPhotos[collection.id];
          return (
            <article id={collection.id === 'retro' ? 'retro' : undefined} key={collection.id} className="collection has-photo">
              <Photo src={src} alt="" fill sizes="(max-width: 600px) 92vw, (max-width: 1500px) 47vw, 700px" />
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

export function BrandShowcase({ images }: { images: ReadonlySet<string> }) {
  return (
    <section className="shell section brands" aria-labelledby="brands-heading">
      <h2 id="brands-heading">Shop by Apparel Brand</h2>
      <div className="brand-grid">
        {brands.map(([id, label]) => {
          const src = brandImage(id);
          return (
            <Link key={id} href={`/shop/brand/${id}`} aria-label={`Browse ${label}`}>
              {images.has(src) ? <Image unoptimized src={src} width={88} height={40} alt={label} /> : label}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function PromotionalBanner({ images }: { images: ReadonlySet<string> }) {
  const hasPreview = images.has(promoImage);
  const alt = hasPreview
    ? 'A studio display of national team football jerseys in rows'
    : 'Argentina national team jerseys on display at the National Historical Museum';

  return (
    <section className="shell campaign has-photo" aria-labelledby="campaign-heading">
      <div className="campaign-copy">
        <h2 id="campaign-heading">The Game<br />Never Stops.</h2>
        <p>Find your colours for matchday and beyond.</p>
        <Link className="pill" href="/shop/national-teams">Shop National Teams <ArrowRight size={16} /></Link>
      </div>
      <div className="campaign-photo">
        <Photo src={hasPreview ? promoImage : campaignPhoto} alt={alt} fill sizes="(max-width: 700px) 92vw, (max-width: 1500px) 55vw, 840px" />
      </div>
    </section>
  );
}
