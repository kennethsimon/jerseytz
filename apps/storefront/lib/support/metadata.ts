import type { Metadata } from 'next';

export const supportPages = {
  'our-story': ['Our Story', 'Football culture, club colours and national team jerseys for fans in Tanzania.'],
  help: ['Help Center', 'Find help with JerseyTZ jerseys, sizes, personalization, orders and checkout.'],
  contact: ['Contact Us', 'Find JerseyTZ customer support information and help topics.'],
  delivery: ['Delivery Information', 'Read about delivery destinations and the checkout preview in Tanzania.', true],
  returns: ['Returns and Exchanges', 'Read the current status of JerseyTZ return and exchange information.', true],
  'size-guide': ['Jersey Size Guide', 'Learn how to measure your chest, waist and jersey length.'],
  'payment-information': ['Payment Information', 'Learn how JerseyTZ displays TZS prices and payment availability.'],
  collections: ['Jersey Collections', 'Explore football jersey collections by team, country and style.'],
  'new-arrivals': ['New Arrivals', 'Find newly released jerseys when verified arrivals are available.', true],
  'retro-jerseys': ['Retro Jerseys', 'Explore the stories behind classic football shirts and retro jerseys.', true],
  privacy: ['Privacy Draft', 'Read how the JerseyTZ storefront preview handles information.', true],
  terms: ['Terms Draft', 'Read the current scope of the JerseyTZ storefront preview.', true],
} as const;

export type SupportPage = keyof typeof supportPages;

export function isSupportPage(page: string): page is SupportPage {
  return Object.hasOwn(supportPages, page);
}

export function siteOrigin() {
  const value = process.env.NEXT_PUBLIC_SITE_URL;
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.origin;
  } catch { /* Wait for a configured public origin. */ }
}

export function supportMetadata(page: SupportPage, noIndex?: boolean): Metadata {
  const [title, description, draft] = supportPages[page];
  const origin = siteOrigin();
  const url = origin ? `${origin}/${page}` : `/${page}`;
  return {
    title: `${title} | JerseyTZ`, description, alternates: { canonical: url },
    openGraph: { title: `${title} | JerseyTZ`, description, ...(origin ? { url } : {}), siteName: 'JerseyTZ', type: 'website' },
    robots: { index: !(noIndex ?? draft), follow: true },
  };
}
