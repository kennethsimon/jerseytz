import Image from 'next/image';
import type { PublishedCatalogue } from '../../../admin/lib/catalogue/public';
import { products } from '../../lib/catalogue';
import { collections, editorialPhotos, story } from '../../lib/support/editorial';
import { storefrontConfig } from '../../lib/storefront-config';
import { Action, Breadcrumb, Intro } from './SupportPage';

type Photo = keyof typeof editorialPhotos;

function EditorialPhoto({ photo, preload = false, sizes = '(max-width: 720px) 92vw, (max-width: 1500px) 52vw, 770px' }: { photo: Photo; preload?: boolean; sizes?: string }) {
  return <div className={`support-photo support-photo-${photo}`}>
    <Image {...editorialPhotos[photo]} fill sizes={sizes} preload={preload} />
  </div>;
}

function ShopActions() {
  return <div className="support-actions">
    <Action primary href="/shop/club-jerseys" label="Shop club jerseys" />
    <Action href="/shop/national-teams" label="Shop national teams" />
  </div>;
}

export function StoryPage() {
  return <div className="shell support-page support-editorial">
    <Breadcrumb title="Our Story" />
    <div className="support-feature">
      <Intro kicker={`Our story · ${storefrontConfig.market}`} title="More than a jersey.">
        <p>Football is more than ninety minutes. It’s identity, community and the colours we carry everywhere.</p>
      </Intro>
      <EditorialPhoto photo="clubs" preload />
    </div>
    <div className="support-essay">
      {story.map(({ title, body, photo }) => <section className="support-essay-row" key={title}>
        <EditorialPhoto photo={photo} />
        <div><h2>{title}</h2><p>{body}</p></div>
      </section>)}
    </div>
    <section className="support-editorial-close">
      <h2>Find your colours.</h2>
      <ShopActions />
    </section>
  </div>;
}

export function CollectionsPage({ newArrivals, catalogue }: { newArrivals: boolean; catalogue?: PublishedCatalogue }) {
  return <div className="shell support-page support-editorial">
    <Breadcrumb title="Collections" />
    <Intro kicker="Explore JerseyTZ" title="Jersey collections"><p>Find the shirt that carries your colours. Start with your club, your country or the era you keep coming back to.</p></Intro>
    <div className="support-collections">
      {collections.map(({ id, title, description, photo, href, category, status }) => {
        const managed = catalogue?.collections.find(row => row.id === (id === 'training' ? 'lifestyle' : id));
        if (catalogue && category && !managed) return null;
        const available = managed ? !!managed.href : category ? products.some(product => product.category === category) : newArrivals;
        const name = managed?.name ?? title;
        return <section className={`support-collection support-collection-${id}`} id={id} key={id}>
          {photo && <EditorialPhoto photo={photo} preload={id === 'clubs'} />}
          <div className="support-collection-copy">
            <h2>{name}</h2><p>{managed?.description ?? description}</p>
            {available ? <Action href={managed?.href ?? href} label={`Explore ${name.toLowerCase()}`} /> : <p className="support-collection-status">{status}</p>}
          </div>
        </section>;
      })}
      {catalogue?.collections.filter(row => !['clubs','national','retro','lifestyle'].includes(row.id)).map(row =>
        <section className="support-collection" key={row.id}>
          <div className="support-collection-copy"><h2>{row.name}</h2><p>{row.description}</p>
            {row.href && <Action href={row.href} label={`Explore ${row.name}`} />}</div>
        </section>)}
    </div>
  </div>;
}

export function RetroPage() {
  return <div className="shell support-page support-editorial">
    <Breadcrumb title="Retro jerseys" />
    <div className="support-feature support-retro-feature">
      <Intro kicker="Retro & legends" title="The game never forgets."><p>Classic club colours and national shirts that bring a player, a season or a single moment back to mind.</p></Intro>
      <EditorialPhoto photo="retro" preload />
    </div>
    <section className="support-editorial-close">
      <h2>Retro jerseys are coming soon.</h2>
      <p>Explore club and national team jerseys in the current catalogue.</p>
      <ShopActions />
    </section>
  </div>;
}

export function NewArrivalsPage() {
  return <div className="shell support-page">
    <Breadcrumb title="New arrivals" />
    <Intro kicker="Explore JerseyTZ" title="New arrivals"><p>Browse the latest jerseys here as verified arrivals are added.</p></Intro>
    <section className="support-editorial-close">
      <h2>No verified new arrivals yet.</h2>
      <p>Browse the current catalogue by club or national team.</p>
      <ShopActions />
    </section>
  </div>;
}
