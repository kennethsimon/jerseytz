import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { Catalogue } from '../../../components/shop/Catalogue';
import { ContactPage } from '../../../components/support/ContactPage';
import { CollectionsPage, NewArrivalsPage, RetroPage, StoryPage } from '../../../components/support/EditorialPages';
import { HelpCenter } from '../../../components/support/HelpCenter';
import { SizeGuide } from '../../../components/support/SizeGuide';
import { Information } from '../../../components/support/SupportPage';
import { storefrontConfig, supportHref } from '../../../lib/storefront-config';
import { informationPages } from '../../../lib/support/content';
import { isSupportPage, supportMetadata, supportPages } from '../../../lib/support/metadata';
import { readStoreCatalogue } from '../../../lib/local-catalogue';
import { resolveScope, scopedProducts } from '../../../lib/shop';
import '../../shop.css';

type Props = { params: Promise<{ page: string }> };

export const dynamicParams = false;
export const revalidate = 3600;

export function generateStaticParams() {
  return Object.keys(supportPages).map(page => ({ page }));
}

export async function generateMetadata({ params }: Props) {
  const { page } = await params;
  if (!isSupportPage(page)) notFound();
  const scope = page === 'new-arrivals' || page === 'retro-jerseys' ? resolveScope([page]) : undefined;
  return supportMetadata(page, scope ? !scopedProducts(scope, undefined, await readStoreCatalogue()).length : undefined);
}

export default async function SupportPage({ params }: Props) {
  const { page } = await params;
  if (!isSupportPage(page)) notFound();

  switch (page) {
    case 'our-story': return <StoryPage />;
    case 'help': return <HelpCenter />;
    case 'contact': return <ContactPage />;
    case 'size-guide': return <SizeGuide />;
    case 'collections': {
      const scope = resolveScope(['new-arrivals']);
      const live = await readStoreCatalogue();
      return <CollectionsPage catalogue={live} newArrivals={!!scope && scopedProducts(scope, undefined, live).length > 0} />;
    }
    case 'new-arrivals':
    case 'retro-jerseys': {
      const scope = resolveScope([page]);
      if (scope && scopedProducts(scope, undefined, await readStoreCatalogue()).length) {
        return <Suspense fallback={<div className="shell support-loading" role="status">Loading jerseys…</div>}><Catalogue scope={scope} /></Suspense>;
      }
      return page === 'new-arrivals' ? <NewArrivalsPage /> : <RetroPage />;
    }
    default: {
      const channels = storefrontConfig.supportChannels;
      return <Information content={informationPages[page]} topics={(page === 'privacy' || page === 'terms') && channels.length > 0
        ? <ul className="support-legal-channels">{channels.map(channel => <li key={supportHref(channel)}><a href={supportHref(channel)}>{channel.label}</a></li>)}</ul>
        : undefined} />;
    }
  }
}
