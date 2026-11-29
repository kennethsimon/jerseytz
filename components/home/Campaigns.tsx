import { ArrowRight } from 'lucide-react';
import Image, { getImageProps } from 'next/image';
import { brands, collections } from '../../lib/catalogue';
import { brandImage, collectionImage, heroImage, mobileHeroImage, promoImage } from '../../lib/image-paths';
import { Photo } from '../shared/Photo';

export function HeroCampaign({ images }: { images: Set<string> }) {
  const hasHero = images.has(heroImage);
  const mobile = images.has(mobileHeroImage) ? getImageProps({
    src: mobileHeroImage, alt: '', fill: true, sizes: '100vw',
  }).props.srcSet : undefined;

  return (
    <section className="hero shell" aria-labelledby="hero-title">
      {hasHero && (
        <picture>
          {mobile && <source media="(max-width: 700px)" srcSet={mobile} sizes="100vw" />}
          <Photo src={heroImage} alt="A footballer in an orange number 10 jersey lining up a shot on goal" fill fetchPriority="high" loading="eager" sizes="(max-width: 700px) 100vw, (max-width: 1530px) 94vw, 1440px" />
        </picture>
      )}
      <div className="hero-content">
        <h1 id="hero-title">Own the Glory.</h1>
        <p>Your club. Your colours. Your story.</p>
        <a className="pill" href="#collections">Shop Collections <ArrowRight size={16} /></a>
      </div>
    </section>
  );
}

export function CollectionGrid({ images }: { images: Set<string> }) {
  return (
    <section className="shell section" id="collections" aria-labelledby="collection-heading">
      <div className="section-heading"><h2 id="collection-heading">Popular Collections</h2></div>
      <div className="collection-grid">
        {collections.map(collection => {
          const src = collectionImage(collection.id);
          return (
            <article id={collection.id === 'retro' ? 'retro' : undefined} key={collection.id} className={`collection${images.has(src) ? ' has-photo' : ''}`}>
              <Photo src={images.has(src) ? src : undefined} alt="" fill sizes="(max-width: 600px) 92vw, (max-width: 1500px) 47vw, 700px" />
              <div className="collection-copy">
                <h3>{collection.title}</h3>
                <p>{collection.description}</p>
                {collection.href
                  ? <a className="pill" href={collection.href}>Explore <ArrowRight size={15} /></a>
                  : <span className="collection-status">Coming soon</span>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function BrandShowcase({ images, onBrowse }: { images: Set<string>; onBrowse: (name: string) => void }) {
  return (
    <section className="shell section brands" aria-labelledby="brands-heading">
      <h2 id="brands-heading">Shop by Apparel Brand</h2>
      <div className="brand-grid">
        {brands.map(([id, label]) => {
          const src = brandImage(id);
          return (
            <button key={id} type="button" aria-label={`Browse ${label}`} onClick={() => onBrowse(label)}>
              {images.has(src) ? <Image unoptimized src={src} width={88} height={40} alt={label} /> : label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function PromotionalBanner({ images }: { images: Set<string> }) {
  return (
    <section className={`shell campaign${images.has(promoImage) ? ' has-photo' : ''}`} aria-labelledby="campaign-heading">
      <div className="campaign-copy">
        <p className="campaign-label">JerseyTZ Edit</p>
        <h2 id="campaign-heading">The Game<br />Never Stops.</h2>
        <p>Find the club colours you’ll wear all season.</p>
        <a className="pill" href="#clubs">Shop Club Jerseys <ArrowRight size={16} /></a>
      </div>
      {images.has(promoImage) && (
        <div className="campaign-photo">
          <Photo src={promoImage} alt="Football shirts on display" fill sizes="(max-width: 700px) 92vw, (max-width: 1500px) 50vw, 720px" />
        </div>
      )}
    </section>
  );
}
