import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { FeedbackProvider } from '../components/shared/FeedbackProvider';
import { defaultLocale } from '../lib/catalogue';
import { StorefrontShell } from '../components/layout/StorefrontShell';
import { availableImages } from '../lib/storefront-images';
import { readStoreCatalogue, usesCatalogueApi } from '../lib/local-catalogue';
import { readPublicStorefrontCms } from '../lib/local-cms';
import { siteOrigin } from '../lib/support/metadata';
import './styles/tokens.css';
import './globals.css';
import './support.css';
import './shopping.css';
import './search.css';
import './styles/primitives.css';
import './styles/motion.css';
import './styles/feedback.css';
import './styles/loading.css';

const jakarta = localFont({ src: './fonts/plus-jakarta-sans.woff2', variable: '--font-jakarta', weight: '400 800', display: 'swap' });
const interTight = localFont({ src: './fonts/inter-tight.woff2', variable: '--font-inter-tight', weight: '100 900', display: 'swap' });

export async function generateMetadata(): Promise<Metadata> {
  const cms = await readPublicStorefrontCms();
  const origin = cms?.seo.canonicalOrigin || siteOrigin();
  const homeOverride = cms?.seo.overrides.find(o => o.entityType === 'homepage');
  const title = homeOverride?.seoTitle || cms?.seo.defaultTitle || 'JerseyTZ | Football Jerseys in Tanzania';
  const description = homeOverride?.seoDescription || cms?.seo.defaultDescription || 'Explore national team, club and retro football jerseys at JerseyTZ.';
  const ogImage = homeOverride?.ogImage || cms?.seo.defaultSocialImage;
  const allowIndex = cms ? cms.seo.allowIndexing && !homeOverride?.noIndex : true;

  return {
    ...(origin ? { metadataBase: new URL(origin) } : {}),
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: cms?.seo.storeName || 'JerseyTZ',
      type: 'website',
      ...(ogImage ? { images: [ogImage] } : {}),
    },
    robots: { index: allowIndex, follow: true },
  };
}

export default async function Layout({ children }: { children: React.ReactNode }) {
  const [catalogue, cms] = await Promise.all([readStoreCatalogue(), readPublicStorefrontCms()]);
  const allImages = [...availableImages(catalogue), ...(cms?.uploadedMediaKeys ?? [])];
  return (
    <html lang={defaultLocale}>
      <body className={`${jakarta.variable} ${interTight.variable}`}>
        <StorefrontShell catalogue={catalogue} liveCatalogue={usesCatalogueApi()} cms={cms} images={allImages}>{children}</StorefrontShell>
        <FeedbackProvider />
      </body>
    </html>
  );
}
