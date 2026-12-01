import { Suspense } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import type { ContentPage } from '../../../../admin/lib/storefront/model';
import { Catalogue } from '../../../components/shop/Catalogue';
import { ContactPage } from '../../../components/support/ContactPage';
import { CollectionsPage, NewArrivalsPage, RetroPage, StoryPage } from '../../../components/support/EditorialPages';
import { HelpCenter } from '../../../components/support/HelpCenter';
import { SizeGuide } from '../../../components/support/SizeGuide';
import { Action, Breadcrumb, Information, Intro, SectionLinks } from '../../../components/support/SupportPage';
import { Photo } from '../../../components/shared/Photo';
import { storefrontConfig, supportHref } from '../../../lib/storefront-config';
import { informationPages, type FaqCategory } from '../../../lib/support/content';
import { isSupportPage, siteOrigin, supportMetadata, supportPages } from '../../../lib/support/metadata';
import { readStoreCatalogue } from '../../../lib/local-catalogue';
import { readPublicStorefrontCms } from '../../../lib/local-cms';
import { resolveScope, scopedProducts } from '../../../lib/shop';
import type { VerifiedSizeChart } from '../../../lib/sizing';
import '../../shop.css';

type Props = { params: Promise<{ page: string }> };

export const revalidate = 3600;

export function generateStaticParams() {
  return Object.keys(supportPages).map(page => ({ page }));
}

export async function generateMetadata({ params }: Props) {
  const { page } = await params;
  const cms = await readPublicStorefrontCms();
  const cmsPage = cms?.pages.find(p => p.slug === page);
  if (cms && cmsPage) {
    const origin = cms.seo.canonicalOrigin || siteOrigin();
    const override = cms.seo.overrides.find(o => o.entityType === 'page' && o.entityId === page);
    const title = override?.seoTitle || cmsPage.seoTitle || `${cmsPage.title} | JerseyTZ`;
    const description = override?.seoDescription || cmsPage.seoDescription || cmsPage.shortDescription;
    return {
      title,
      description,
      alternates: { canonical: origin ? `${origin}/${page}` : `/${page}` },
      robots: { index: !override?.noIndex && cms.seo.allowIndexing, follow: true },
    };
  }
  if (!isSupportPage(page)) notFound();
  const scope = page === 'new-arrivals' || page === 'retro-jerseys' ? resolveScope([page]) : undefined;
  return supportMetadata(page, scope ? !scopedProducts(scope, undefined, await readStoreCatalogue()).length : undefined);
}

function CmsStructuredPage({ pageData, cmsFaqs }: { pageData: ContentPage; cmsFaqs: readonly FaqCategory[] }) {
  const headings = pageData.blocks
    .filter((b): b is Extract<ContentPage['blocks'][number], { type: 'heading' }> => b.type === 'heading')
    .map(h => ({ id: h.sectionId, title: h.text }));

  return <div className="shell support-page">
    <Breadcrumb title={pageData.title} />
    <Intro title={pageData.title} kicker={pageData.kicker}><p>{pageData.shortDescription}</p></Intro>
    <div className="support-columns">
      {headings.length > 0 && <SectionLinks sections={headings} />}
      <div className="support-reading">
        {pageData.notice && <p className="support-notice">{pageData.notice}</p>}
        {pageData.blocks.map(blk => {
          if (blk.type === 'heading') return <h2 id={blk.sectionId} key={blk.id}>{blk.text}</h2>;
          if (blk.type === 'paragraph') return <p key={blk.id}>{blk.text}</p>;
          if (blk.type === 'bullet-list') return <ul key={blk.id}>{blk.items.map((item, i) => <li key={i}>{item}</li>)}</ul>;
          if (blk.type === 'numbered-list') return <ol key={blk.id}>{blk.items.map((item, i) => <li key={i}>{item}</li>)}</ol>;
          if (blk.type === 'divider') return <hr key={blk.id} />;
          if (blk.type === 'cta') return <div key={blk.id}><Action href={blk.href} label={blk.label} primary={blk.primary} /></div>;
          if (blk.type === 'image' && blk.src) {
            return <figure key={blk.id} style={{ margin: '16px 0' }}>
              <div style={{ position: 'relative', aspectRatio: '16 / 10', background: '#f5f5f5' }}>
                <Photo src={blk.src} alt={blk.alt} fill sizes="(max-width: 720px) 92vw, 760px" />
              </div>
              {blk.caption && <figcaption style={{ fontSize: 12, color: '#626262', marginTop: 6 }}>{blk.caption}</figcaption>}
            </figure>;
          }
          if (blk.type === 'faq-group') {
            const cat = cmsFaqs.find(c => c.id === blk.categoryId);
            if (!cat) return null;
            return <section className="support-faq" key={blk.id}>
              <h3>{cat.title}</h3>
              {cat.entries.map(e => (
                <details key={e.question}><summary>{e.question}</summary><div><p>{e.answer}</p></div></details>
              ))}
            </section>;
          }
          if (blk.type === 'contact-card') {
            return <section className="support-callout" key={blk.id}>
              <h3>{blk.heading}</h3>
              <p>{blk.note}</p>
              <Action primary href="/contact" label="Contact JerseyTZ" />
            </section>;
          }
          if (blk.type === 'table') {
            return <div className="support-chart" key={blk.id}>
              <table>
                {blk.caption && <caption>{blk.caption}</caption>}
                <thead><tr>{blk.headers.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
                <tbody>{blk.rows.map((r, ri) => <tr key={ri}>{r.map((cell, ci) => <td key={ci}>{cell}</td>)}</tr>)}</tbody>
              </table>
            </div>;
          }
          return null;
        })}
      </div>
    </div>
  </div>;
}

export default async function SupportPage({ params }: Props) {
  const { page } = await params;
  const cms = await readPublicStorefrontCms();

  // Check automatic slug redirect records first
  const redirectMatch = cms?.redirects.find(r => r.fromSlug === page);
  if (redirectMatch) {
    permanentRedirect(`/${redirectMatch.toSlug}`);
  }

  const mappedFaqs: FaqCategory[] | undefined = cms?.faqs.map(cat => ({
    id: cat.id,
    title: cat.title,
    entries: cat.entries.map(e => ({
      question: e.question,
      answer: e.answer,
      ...(e.linkLabel && e.linkHref ? { link: { label: e.linkLabel, href: e.linkHref } } : {}),
      ...(e.keywords ? { keywords: e.keywords } : {}),
    })),
  }));

  const mappedCharts: VerifiedSizeChart[] | undefined = cms?.sizeGuides.map(g => ({
    brand: g.brand as VerifiedSizeChart['brand'],
    audience: g.audience,
    source: g.source,
    edition: g.edition,
    unit: g.unit,
    rows: g.rows.map(r => ({
      size: r.size,
      chest: r.chest,
      ...(r.waist ? { waist: r.waist } : {}),
      ...(r.length ? { length: r.length } : {}),
    })),
  }));

  // Render published CMS page if configured (supports both migrated system pages & new custom pages)
  const cmsPage = cms?.pages.find(p => p.slug === page);
  if (cmsPage && !['our-story', 'help', 'contact', 'size-guide', 'collections', 'new-arrivals', 'retro-jerseys'].includes(page)) {
    return <CmsStructuredPage pageData={cmsPage} cmsFaqs={mappedFaqs ?? []} />;
  }

  if (!isSupportPage(page)) notFound();

  switch (page) {
    case 'our-story': return <StoryPage />;
    case 'help': return <HelpCenter managedCategories={mappedFaqs} />;
    case 'contact': return <ContactPage />;
    case 'size-guide': return <SizeGuide managedCharts={mappedCharts} />;
    case 'collections': {
      const scope = resolveScope(['new-arrivals']);
      const live = await readStoreCatalogue();
      return <CollectionsPage catalogue={live} newArrivals={!!scope && scopedProducts(scope, undefined, live).length > 0} />;
    }
    case 'new-arrivals':
    case 'retro-jerseys': {
      const scope = resolveScope([page]);
      const live = await readStoreCatalogue();
      if (scope && scopedProducts(scope, undefined, live).length) {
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
