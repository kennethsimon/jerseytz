import type { Catalogue } from '../catalogue/model.ts';
import { effectiveCampaignStatus, type MarketingState } from '../marketing/model.ts';

export const bannerTypes = [
  ['homepage-hero', 'Homepage hero'],
  ['promotional', 'Promotional banner'],
  ['collection', 'Collection banner'],
  ['category', 'Category banner'],
  ['campaign', 'Campaign banner'],
  ['flash-sale', 'Flash sale banner'],
] as const;
export type BannerType = (typeof bannerTypes)[number][0];

export const mediaCategories = [
  ['products', 'Product photography'],
  ['banners', 'Homepage banners'],
  ['collections', 'Collection imagery'],
  ['crests', 'Club crests'],
  ['flags', 'National flags'],
  ['brands', 'Brand logos'],
  ['campaigns', 'Campaign assets'],
  ['general', 'General content'],
] as const;
export type MediaCategory = (typeof mediaCategories)[number][0];

export const announcementTreatments = [
  ['dark', 'Editorial black'],
  ['neutral', 'Subtle warm surface'],
  ['accent', 'JerseyTZ red accent'],
] as const;
export type AnnouncementTreatment = (typeof announcementTreatments)[number][0];

export const navItemTypes = [
  ['page', 'Internal page'],
  ['product', 'Product'],
  ['collection', 'Collection'],
  ['category', 'Category'],
  ['team', 'Team'],
  ['brand', 'Brand'],
  ['external', 'Approved external URL'],
] as const;
export type NavItemType = (typeof navItemTypes)[number][0];

export type FocalPoint = { x: number; y: number };

export type Banner = {
  id: string;
  name: string;
  type: BannerType;
  placement: string;
  desktopImage: string;
  tabletImage: string;
  mobileImage: string;
  alt: string;
  focalPoint: FocalPoint;
  eyebrow: string;
  headline: string;
  description: string;
  buttonLabel: string;
  buttonHref: string;
  campaignId: string;
  collectionId: string;
  status: 'draft' | 'published' | 'archived';
  startAt: string | null;
  endAt: string | null;
  updatedAt: string;
};

export type Announcement = {
  id: string;
  name: string;
  message: string;
  linkLabel: string;
  linkHref: string;
  treatment: AnnouncementTreatment;
  startAt: string | null;
  endAt: string | null;
  priority: number;
  active: boolean;
  updatedAt: string;
};

export type MediaAsset = {
  id: string;
  key: string;
  filename: string;
  mimeType: string;
  bytes: number;
  width: number | null;
  height: number | null;
  alt: string;
  category: MediaCategory;
  isBundled: boolean;
  createdAt: string;
  updatedAt: string;
};

/** Provider-independent storage boundary prepared for Cloudflare R2 or compatible object storage. */
export interface MediaStorageAdapter {
  readonly driver: 'local-dev' | 'cloudflare-r2';
  putObject(input: {
    bytes: Uint8Array;
    mimeType: string;
    filename: string;
  }): Promise<{ key: string; publicUrl: string }>;
  deleteObject(key: string): Promise<void>;
}

export type HomepageSection =
  | {
      id: string;
      type: 'hero';
      visible: boolean;
      eyebrow: string;
      headline: string;
      description: string;
      desktopImage: string;
      mobileImage: string;
      alt: string;
      focalPoint: FocalPoint;
      primaryLabel: string;
      primaryHref: string;
      secondaryLabel: string;
      secondaryHref: string;
      align: 'start' | 'center';
      overlay: 'editorial' | 'subtle' | 'strong';
      startAt: string | null;
      endAt: string | null;
    }
  | {
      id: string;
      type: 'catalogue-note';
      visible: boolean;
      text: string;
    }
  | {
      id: string;
      type: 'product-showcase';
      visible: boolean;
      title: string;
      subtitle: string;
      selectionMode: 'category' | 'manual' | 'new-arrivals' | 'best-sellers';
      category: 'national' | 'club' | 'retro' | '';
      productIds: string[];
      maxItems: number;
      linkLabel: string;
      linkHref: string;
    }
  | {
      id: string;
      type: 'collections';
      visible: boolean;
      title: string;
      collectionIds: string[];
    }
  | {
      id: string;
      type: 'brands';
      visible: boolean;
      title: string;
      brandIds: string[];
    }
  | {
      id: string;
      type: 'promo-banner';
      visible: boolean;
      bannerId: string;
      eyebrow: string;
      headline: string;
      description: string;
      desktopImage: string;
      mobileImage: string;
      alt: string;
      buttonLabel: string;
      buttonHref: string;
      campaignId: string;
      discountId: string;
      startAt: string | null;
      endAt: string | null;
    }
  | {
      id: string;
      type: 'featured-teams';
      visible: boolean;
      teamType: 'club' | 'national';
      title: string;
      teamIds: string[];
      linkLabel: string;
      linkHref: string;
    }
  | {
      id: string;
      type: 'flash-sale';
      visible: boolean;
      flashSaleId: string;
      titleOverride: string;
      showCountdown: boolean;
      buttonLabel: string;
    }
  | {
      id: string;
      type: 'store-benefits';
      visible: boolean;
      title: string;
      items: {
        id: string;
        icon: 'truck' | 'wallet' | 'shirt' | 'help';
        title: string;
        description: string;
      }[];
    }
  | {
      id: string;
      type: 'newsletter';
      visible: boolean;
      headline: string;
      description: string;
      buttonLabel: string;
      consentText: string;
    };

export type ContentBlock =
  | { id: string; type: 'heading'; sectionId: string; text: string }
  | { id: string; type: 'paragraph'; text: string }
  | { id: string; type: 'image'; src: string; alt: string; caption: string }
  | { id: string; type: 'bullet-list'; items: string[] }
  | { id: string; type: 'numbered-list'; items: string[] }
  | { id: string; type: 'divider' }
  | { id: string; type: 'cta'; label: string; href: string; primary: boolean }
  | { id: string; type: 'faq-group'; categoryId: string }
  | { id: string; type: 'contact-card'; heading: string; note: string }
  | { id: string; type: 'table'; caption: string; headers: string[]; rows: string[][] };

export type ContentPage = {
  id: string;
  slug: string;
  title: string;
  kicker: string;
  shortDescription: string;
  notice: string;
  featuredImage: string;
  pageType: 'policy' | 'support' | 'editorial' | 'custom';
  isSystemRoute: boolean;
  status: 'draft' | 'published' | 'archived';
  publishAt: string | null;
  seoTitle: string;
  seoDescription: string;
  blocks: ContentBlock[];
  draftBlocks: ContentBlock[];
  hasUnpublishedDraft: boolean;
  updatedAt: string;
  publishedAt: string | null;
};

export type FaqItemRecord = {
  id: string;
  question: string;
  answer: string;
  linkLabel: string;
  linkHref: string;
  keywords: string;
  visible: boolean;
  order: number;
};

export type FaqCategoryRecord = {
  id: string;
  title: string;
  visible: boolean;
  order: number;
  entries: FaqItemRecord[];
};

export type SizeChartRecord = {
  id: string;
  brand: string;
  audience: 'adult' | 'youth';
  edition: string;
  unit: 'cm' | 'in';
  source: string;
  fitGuidance: string;
  visible: boolean;
  rows: { size: string; chest: string; waist: string; length: string }[];
  updatedAt: string;
};

export type NavigationItem = {
  id: string;
  label: string;
  itemType: NavItemType;
  targetId: string;
  href: string;
  parentId: string;
  order: number;
  visible: boolean;
  openInNewTab: boolean;
};

export type FooterColumnConfig = {
  id: string;
  title: string;
  items: NavigationItem[];
};

export type NavigationConfig = {
  headerMain: NavigationItem[];
  headerUtility: NavigationItem[];
  mobileLinks: NavigationItem[];
  footerColumns: FooterColumnConfig[];
  updatedAt: string;
};

export type EntitySeoOverride = {
  entityType: 'homepage' | 'page' | 'product' | 'collection' | 'team' | 'brand';
  entityId: string;
  seoTitle: string;
  seoDescription: string;
  ogImage: string;
  noIndex: boolean;
};

export type SeoConfig = {
  storeName: string;
  defaultTitle: string;
  titleTemplate: string;
  defaultDescription: string;
  defaultSocialImage: string;
  canonicalOrigin: string;
  allowIndexing: boolean;
  overrides: EntitySeoOverride[];
  updatedAt: string;
};

export type StorefrontSettings = {
  storeName: string;
  tagline: string;
  utilityTagline: string;
  logoPrimary: string;
  logoAccent: string;
  faviconKey: string;
  contactEmail: string;
  contactPhone: string;
  whatsappPhone: string;
  socialLinks: {
    instagram: string;
    x: string;
    tiktok: string;
    facebook: string;
  };
  footerCopyright: string;
  defaultSocialImage: string;
  announcementMode: 'highest-priority' | 'rotate';
  timezone: string;
  updatedAt: string;
};

export type ContentRevision = {
  id: string;
  reference: string;
  contentType: 'homepage' | 'page' | 'navigation' | 'banner' | 'seo' | 'settings';
  contentId: string;
  contentName: string;
  summary: string;
  createdAt: string;
  publishedAt: string | null;
  actor: string;
  payload: unknown;
};

export type PageRedirect = {
  fromSlug: string;
  toSlug: string;
  createdAt: string;
};

export type StorefrontCmsState = {
  revision: number;
  sequence: number;
  homepageDraft: {
    sections: HomepageSection[];
    updatedAt: string;
    hasUnpublishedChanges: boolean;
  };
  homepagePublished: {
    sections: HomepageSection[];
    publishedAt: string;
    revisionReference: string;
  };
  banners: Banner[];
  announcements: Announcement[];
  media: MediaAsset[];
  pages: ContentPage[];
  redirects: PageRedirect[];
  faqs: FaqCategoryRecord[];
  sizeGuides: SizeChartRecord[];
  navigationDraft: NavigationConfig;
  navigationPublished: NavigationConfig;
  hasNavigationDraft: boolean;
  seo: SeoConfig;
  settings: StorefrontSettings;
  revisions: ContentRevision[];
};

export const RESERVED_PAGE_SLUGS = new Set([
  'shop',
  'products',
  'bag',
  'wishlist',
  'checkout',
  'search',
  'login',
  'register',
  'verify',
  'forgot-password',
  'reset-password',
  'account',
  'admin',
  'admin-api',
  'api',
  'track-order',
  'order',
  'order-confirmation',
  'catalogue-media',
  'dev',
  'sitemap.xml',
  'robots.txt',
  'icon.svg',
  'collections',
  'new-arrivals',
  'retro-jerseys',
]);

export function sanitizePlainText(input: string, maxLen = 4000): string {
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/(?![\t\n\r])\p{Cc}/gu, '')
    .trim()
    .slice(0, maxLen);
}

export function isScheduleActive(
  startAt: string | null | undefined,
  endAt: string | null | undefined,
  nowIso = new Date().toISOString(),
): boolean {
  const now = Date.parse(nowIso);
  if (startAt) {
    const s = Date.parse(startAt);
    if (!Number.isNaN(s) && now < s) return false;
  }
  if (endAt) {
    const e = Date.parse(endAt);
    if (!Number.isNaN(e) && now >= e) return false;
  }
  return true;
}

export function resolveActiveAnnouncements(
  state: StorefrontCmsState,
  nowIso = new Date().toISOString(),
): Announcement[] {
  const eligible = state.announcements
    .filter(
      a => a.active && a.message.trim().length > 0 && isScheduleActive(a.startAt, a.endAt, nowIso),
    )
    .sort((a, b) => b.priority - a.priority || b.updatedAt.localeCompare(a.updatedAt));
  if (!eligible.length) return [];
  return state.settings.announcementMode === 'rotate' ? eligible : [eligible[0]];
}

export function defaultHomepageSections(): HomepageSection[] {
  return [
    {
      id: 'sec-hero',
      type: 'hero',
      visible: true,
      eyebrow: '',
      headline: 'Own the Glory.',
      description: 'Your club. Your colours. Your story.',
      desktopImage: '/images/campaign/hero-editorial.webp',
      mobileImage: '/images/campaign/hero-editorial-mobile.webp',
      alt: 'Galatasaray supporters wearing red and orange striped jerseys on a city street',
      focalPoint: { x: 50, y: 50 },
      primaryLabel: 'Shop Collections',
      primaryHref: '/collections',
      secondaryLabel: '',
      secondaryHref: '',
      align: 'start',
      overlay: 'editorial',
      startAt: null,
      endAt: null,
    },
    {
      id: 'sec-note',
      type: 'catalogue-note',
      visible: true,
      text: 'Storefront preview · Sample prices in TZS',
    },
    {
      id: 'sec-national',
      type: 'product-showcase',
      visible: true,
      title: 'National Team Collection',
      subtitle: '',
      selectionMode: 'category',
      category: 'national',
      productIds: [],
      maxItems: 4,
      linkLabel: 'National team jerseys',
      linkHref: '/shop/national-teams',
    },
    {
      id: 'sec-clubs',
      type: 'product-showcase',
      visible: true,
      title: 'Most Popular Jerseys',
      subtitle: '',
      selectionMode: 'category',
      category: 'club',
      productIds: [],
      maxItems: 4,
      linkLabel: 'Club jerseys',
      linkHref: '/shop/club-jerseys',
    },
    {
      id: 'sec-collections',
      type: 'collections',
      visible: true,
      title: 'Popular Collections',
      collectionIds: ['clubs', 'national', 'retro', 'lifestyle'],
    },
    {
      id: 'sec-brands',
      type: 'brands',
      visible: true,
      title: 'Shop by Apparel Brand',
      brandIds: [],
    },
    {
      id: 'sec-promo',
      type: 'promo-banner',
      visible: true,
      bannerId: 'banner-promo-main',
      eyebrow: '',
      headline: 'The Game\nNever Stops.',
      description: 'Find your colours for matchday and beyond.',
      desktopImage: '/images/campaign/promo.webp',
      mobileImage: '/images/storefront/promo.webp',
      alt: 'A studio display of national team football jerseys in rows',
      buttonLabel: 'Shop National Teams',
      buttonHref: '/shop/national-teams',
      campaignId: 'camp-season-kickoff',
      discountId: 'disc-matchday10',
      startAt: null,
      endAt: null,
    },
  ];
}

function defaultNavigation(now: string): NavigationConfig {
  const item = (
    id: string,
    label: string,
    href: string,
    itemType: NavItemType,
    order: number,
    targetId = '',
  ): NavigationItem => ({
    id,
    label,
    itemType,
    targetId,
    href,
    parentId: '',
    order,
    visible: true,
    openInNewTab: false,
  });
  return {
    headerMain: [
      item('nav-national', 'National Teams', '/shop/national-teams', 'category', 0, 'national'),
      item('nav-clubs', 'Club Jerseys', '/shop/club-jerseys', 'category', 1, 'club'),
      item('nav-retro', 'Retro Jerseys', '/retro-jerseys', 'page', 2, 'retro-jerseys'),
      item('nav-new', 'New Arrivals', '/new-arrivals', 'page', 3, 'new-arrivals'),
      item('nav-collections', 'Collections', '/collections', 'page', 4, 'collections'),
    ],
    headerUtility: [
      item('util-story', 'Our Story', '/our-story', 'page', 0, 'our-story'),
      item('util-help', 'Help Center', '/help', 'page', 1, 'help'),
      item('util-contact', 'Contact', '/contact', 'page', 2, 'contact'),
    ],
    mobileLinks: [
      item('mob-story', 'Our Story', '/our-story', 'page', 0, 'our-story'),
      item('mob-help', 'Help Center', '/help', 'page', 1, 'help'),
      item('mob-contact', 'Contact', '/contact', 'page', 2, 'contact'),
      item('mob-delivery', 'Delivery', '/delivery', 'page', 3, 'delivery'),
      item('mob-returns', 'Returns and exchanges', '/returns', 'page', 4, 'returns'),
      item('mob-size', 'Size guide', '/size-guide', 'page', 5, 'size-guide'),
      item(
        'mob-payment',
        'Payment information',
        '/payment-information',
        'page',
        6,
        'payment-information',
      ),
      item('mob-account', 'Customer Account', '/account', 'page', 7, 'account'),
    ],
    footerColumns: [
      {
        id: 'col-shop',
        title: 'Shop',
        items: [
          item('f-nat', 'National teams', '/shop/national-teams', 'category', 0, 'national'),
          item('f-club', 'Club jerseys', '/shop/club-jerseys', 'category', 1, 'club'),
          item('f-retro', 'Retro jerseys', '/retro-jerseys', 'page', 2, 'retro-jerseys'),
          item('f-new', 'New arrivals', '/new-arrivals', 'page', 3, 'new-arrivals'),
          item('f-col', 'Collections', '/collections', 'page', 4, 'collections'),
        ],
      },
      {
        id: 'col-service',
        title: 'Customer Service',
        items: [
          item('f-help', 'Help Center', '/help', 'page', 0, 'help'),
          item('f-contact', 'Contact', '/contact', 'page', 1, 'contact'),
          item('f-del', 'Delivery information', '/delivery', 'page', 2, 'delivery'),
          item('f-ret', 'Returns and exchanges', '/returns', 'page', 3, 'returns'),
          item('f-size', 'Size guide', '/size-guide', 'page', 4, 'size-guide'),
        ],
      },
      {
        id: 'col-about',
        title: 'About JerseyTZ',
        items: [
          item('f-story', 'Our story', '/our-story', 'page', 0, 'our-story'),
          item('f-privacy', 'Privacy', '/privacy', 'page', 1, 'privacy'),
          item('f-terms', 'Terms', '/terms', 'page', 2, 'terms'),
        ],
      },
      {
        id: 'col-account',
        title: 'Customer Account',
        items: [
          item('f-wish', 'Wishlist', '/wishlist', 'page', 0, 'wishlist'),
          item('f-acc', 'Account', '/account', 'page', 1, 'account'),
          item('f-track', 'Track an order', '/track-order', 'page', 2, 'track-order'),
          item(
            'f-pay',
            'Payment information',
            '/payment-information',
            'page',
            3,
            'payment-information',
          ),
        ],
      },
    ],
    updatedAt: now,
  };
}

function defaultBundledMedia(now: string): MediaAsset[] {
  const row = (
    id: string,
    key: string,
    category: MediaCategory,
    alt: string,
    width: number | null = 1200,
    height: number | null = 900,
    bytes = 98000,
  ): MediaAsset => ({
    id,
    key,
    filename: key.split('/').pop() ?? key,
    mimeType: key.endsWith('.svg') ? 'image/svg+xml' : 'image/webp',
    bytes,
    width,
    height,
    alt,
    category,
    isBundled: true,
    createdAt: now,
    updatedAt: now,
  });

  return [
    row(
      'med-hero-ed',
      '/images/campaign/hero-editorial.webp',
      'banners',
      'Galatasaray supporters wearing red and orange striped jerseys on a city street',
      1600,
      1000,
      180000,
    ),
    row(
      'med-hero-ed-mob',
      '/images/campaign/hero-editorial-mobile.webp',
      'banners',
      'Mobile editorial hero photograph of football supporters',
      900,
      1200,
      110000,
    ),
    row(
      'med-hero',
      '/images/campaign/hero.webp',
      'banners',
      'A footballer in an orange number 10 jersey lining up a shot on goal',
      1600,
      1000,
      165000,
    ),
    row(
      'med-hero-mob',
      '/images/campaign/hero-mobile.webp',
      'banners',
      'Mobile hero photograph of footballer lining up a shot',
      900,
      1200,
      96000,
    ),
    row(
      'med-promo',
      '/images/campaign/promo.webp',
      'campaigns',
      'A studio display of national team football jerseys in rows',
      1400,
      960,
      134000,
    ),
    row(
      'med-sf-clubs',
      '/images/storefront/clubs.webp',
      'collections',
      'Club jerseys editorial photograph',
      1200,
      900,
      363356,
    ),
    row(
      'med-sf-national',
      '/images/storefront/national.webp',
      'collections',
      'National teams editorial photograph',
      1200,
      900,
      99328,
    ),
    row(
      'med-sf-retro',
      '/images/storefront/retro.webp',
      'collections',
      'Retro football jerseys photograph',
      1200,
      900,
      73600,
    ),
    row(
      'med-sf-lifestyle',
      '/images/storefront/lifestyle.webp',
      'collections',
      'Football training & lifestyle photograph',
      1200,
      900,
      155846,
    ),
    row(
      'med-sf-promo',
      '/images/storefront/promo.webp',
      'campaigns',
      'Argentina national team jerseys on display',
      1200,
      900,
      133706,
    ),
    ...[
      'argentina',
      'barcelona',
      'bayern',
      'chelsea',
      'germany',
      'portugal',
      'real-madrid',
      'spain',
    ].map(slug =>
      row(
        `med-prod-${slug}`,
        `/images/products/${slug}.webp`,
        'products',
        `${slug.replace('-', ' ')} jersey product photo`,
        900,
        1125,
        84000,
      ),
    ),
    ...['argentina', 'germany', 'portugal', 'spain'].map(slug =>
      row(
        `med-flag-${slug}`,
        `/images/catalogue/${slug}.webp`,
        'flags',
        `${slug} national emblem`,
        256,
        256,
        3200,
      ),
    ),
    ...[
      'adidas',
      'nike',
      'puma',
      'new-balance',
      'umbro',
      'macron',
      'kappa',
      'hummel',
      'reebok',
    ].map(slug =>
      row(
        `med-brand-${slug}`,
        `/images/brands/${slug}.svg`,
        'brands',
        `${slug} brand mark`,
        160,
        64,
        2400,
      ),
    ),
  ];
}

function makeInfoBlocks(
  sections: { id: string; title: string; body: string[]; link?: { label: string; href: string } }[],
): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  for (const sec of sections) {
    blocks.push({ id: `h-${sec.id}`, type: 'heading', sectionId: sec.id, text: sec.title });
    for (let i = 0; i < sec.body.length; i++) {
      blocks.push({ id: `p-${sec.id}-${i}`, type: 'paragraph', text: sec.body[i] });
    }
    if (sec.link) {
      blocks.push({
        id: `cta-${sec.id}`,
        type: 'cta',
        label: sec.link.label,
        href: sec.link.href,
        primary: false,
      });
    }
  }
  return blocks;
}

function defaultPages(now: string): ContentPage[] {
  const build = (
    slug: string,
    title: string,
    kicker: string,
    shortDescription: string,
    notice: string,
    pageType: ContentPage['pageType'],
    blocks: ContentBlock[],
  ): ContentPage => ({
    id: `page-${slug}`,
    slug,
    title,
    kicker,
    shortDescription,
    notice,
    featuredImage: '',
    pageType,
    isSystemRoute: true,
    status: 'published',
    publishAt: null,
    seoTitle: `${title} | JerseyTZ`,
    seoDescription: shortDescription,
    blocks,
    draftBlocks: structuredClone(blocks),
    hasUnpublishedDraft: false,
    updatedAt: now,
    publishedAt: now,
  });

  return [
    build(
      'delivery',
      'Delivery information',
      'Customer service',
      'What to check before planning delivery to an address in Tanzania.',
      'Delivery rates are calculated at checkout by Tanzanian region and district.',
      'support',
      makeInfoBlocks([
        {
          id: 'dar-es-salaam',
          title: 'Dar es Salaam',
          body: [
            'At checkout, choose Dar es Salaam and your district. Add the ward and a nearby landmark if they help identify the address.',
          ],
        },
        {
          id: 'other-regions',
          title: 'Other regions',
          body: [
            'Use the region and district selectors for addresses outside Dar es Salaam. Delivery rates depend on the destination zone and method selected.',
          ],
        },
        {
          id: 'zanzibar',
          title: 'Zanzibar',
          body: [
            'The address form includes Zanzibar regions, districts and shehia across Unguja and Pemba.',
          ],
        },
        {
          id: 'charges',
          title: 'Delivery charges',
          body: [
            'Checkout itemizes jerseys, selected printing, discounts and your destination delivery quote before payment.',
          ],
          link: { label: 'Review your bag', href: '/bag' },
        },
        {
          id: 'tracking',
          title: 'Tracking your order',
          body: [
            'Use your order reference and checkout phone or email on the tracking page to follow preparation and dispatch updates.',
          ],
          link: { label: 'Track an order', href: '/track-order' },
        },
      ]),
    ),
    build(
      'returns',
      'Returns and exchanges',
      'Customer service',
      'Find out which details to have ready when asking about a jersey.',
      'Return and exchange terms, eligibility, deadlines and refund timing are pending business and legal review.',
      'policy',
      makeInfoBlocks([
        {
          id: 'eligibility',
          title: 'Return and exchange eligibility',
          body: [
            'JerseyTZ will publish final eligibility criteria and request instructions before opening live commercial orders.',
          ],
        },
        {
          id: 'incorrect-or-damaged',
          title: 'Incorrect or damaged items',
          body: [
            'Keep your order reference and a description of the issue. Photos can help explain damage or show that the jersey differs from the order.',
          ],
        },
        {
          id: 'size',
          title: 'Size exchanges',
          body: [
            'Check the size and edition on your order. Measure a jersey you already wear comfortably and use the brand’s verified chart when available.',
          ],
          link: { label: 'Read the size guide', href: '/size-guide' },
        },
        {
          id: 'personalization',
          title: 'Personalized jerseys',
          body: [
            'Eligibility for personalized jerseys is pending review. Keep the requested name and number handy if reporting a print issue.',
          ],
        },
      ]),
    ),
    build(
      'payment-information',
      'Payment information',
      'Customer service',
      'See how JerseyTZ displays prices and supported payment options.',
      'Checkout currently operates in simulated sandbox payment mode until live gateway activation.',
      'support',
      makeInfoBlocks([
        {
          id: 'prices',
          title: 'Prices in Tanzanian shillings',
          body: [
            'All prices are displayed in TZS. Printing fees, discounts and delivery charges are itemized clearly at checkout.',
          ],
        },
        {
          id: 'mobile-money',
          title: 'Mobile money',
          body: [
            'Supported mobile money options include M-Pesa, Airtel Money, Mixx by Yas and HaloPesa once live provider credentials are connected.',
          ],
        },
        {
          id: 'authorization',
          title: 'Payment authorization',
          body: [
            'Always authorize mobile money prompts on your own handset and keep your PIN and verification codes private.',
          ],
          link: { label: 'Read checkout help', href: '/help#payments' },
        },
      ]),
    ),
    build(
      'privacy',
      'Privacy',
      'Policy draft',
      'A summary of how the storefront handles information.',
      'Draft for business and legal review. The approved privacy policy is pending.',
      'policy',
      makeInfoBlocks([
        {
          id: 'browser-storage',
          title: 'What your browser keeps',
          body: [
            'The bag stores selected jerseys, sizes and printing details in local storage. The wishlist stores saved product identifiers.',
          ],
        },
        {
          id: 'checkout',
          title: 'Checkout and contact forms',
          body: [
            'Checkout keeps region, district and ward selections in session storage so delivery quotes stay accurate while you browse.',
          ],
        },
        {
          id: 'help',
          title: 'Privacy questions',
          body: [
            'The approved policy will identify the responsible business and explain how to make a privacy request.',
          ],
          link: { label: 'Contact JerseyTZ', href: '/contact' },
        },
      ]),
    ),
    build(
      'terms',
      'Terms',
      'Policy draft',
      'The current scope of the JerseyTZ storefront.',
      'Draft for business and legal review. The approved terms of sale are pending.',
      'policy',
      makeInfoBlocks([
        {
          id: 'catalogue',
          title: 'Catalogue and pricing',
          body: [
            'The catalogue lets you browse football jerseys and compare prices, sizes and printing options in TZS.',
          ],
        },
        {
          id: 'ordering',
          title: 'Orders and payment',
          body: [
            'The approved commercial purchase, cancellation and refund terms will be published before live gateway activation.',
          ],
          link: { label: 'Read payment information', href: '/payment-information' },
        },
      ]),
    ),
  ];
}

function defaultFaqs(): FaqCategoryRecord[] {
  return [
    {
      id: 'orders',
      title: 'Orders',
      visible: true,
      order: 0,
      entries: [
        {
          id: 'faq-1',
          question: 'How do I place an order?',
          answer:
            'Choose a jersey and size, add it to your bag, review any discount codes, and proceed to checkout.',
          linkLabel: 'Open your bag',
          linkHref: '/bag',
          keywords: 'buy order bag',
          visible: true,
          order: 0,
        },
        {
          id: 'faq-2',
          question: 'Can I change my order?',
          answer:
            'You can edit quantities, sizes and printing in the bag before checkout. Changes to placed orders depend on fulfillment stage.',
          linkLabel: '',
          linkHref: '',
          keywords: 'edit modify',
          visible: true,
          order: 1,
        },
        {
          id: 'faq-3',
          question: 'How can I track my order?',
          answer: 'Enter your order reference and phone or email on the order tracking page.',
          linkLabel: 'Track an order',
          linkHref: '/track-order',
          keywords: 'status tracking',
          visible: true,
          order: 2,
        },
      ],
    },
    {
      id: 'delivery',
      title: 'Delivery',
      visible: true,
      order: 1,
      entries: [
        {
          id: 'faq-4',
          question: 'How are delivery charges calculated?',
          answer:
            'Charges depend on your Tanzanian region, district, order subtotal and chosen delivery speed.',
          linkLabel: 'Delivery information',
          linkHref: '/delivery',
          keywords: 'shipping cost Zanzibar Dar es Salaam',
          visible: true,
          order: 0,
        },
      ],
    },
    {
      id: 'payments',
      title: 'Payments',
      visible: true,
      order: 2,
      entries: [
        {
          id: 'faq-5',
          question: 'Which payment methods are supported?',
          answer:
            'Mobile money (M-Pesa, Airtel Money, Mixx by Yas, HaloPesa) and bank cards are configurable from the Payments settings.',
          linkLabel: 'Payment information',
          linkHref: '/payment-information',
          keywords: 'mpesa airtel card',
          visible: true,
          order: 0,
        },
      ],
    },
    {
      id: 'sizes',
      title: 'Jersey sizes and fit',
      visible: true,
      order: 3,
      entries: [
        {
          id: 'faq-6',
          question: 'How do I choose my jersey size?',
          answer:
            'Measure your chest and waist, and compare with a verified manufacturer chart for the exact jersey edition on the Size Guide page.',
          linkLabel: 'Size guide',
          linkHref: '/size-guide',
          keywords: 'fit measurements adult youth',
          visible: true,
          order: 0,
        },
      ],
    },
    {
      id: 'personalization',
      title: 'Personalization',
      visible: true,
      order: 4,
      entries: [
        {
          id: 'faq-7',
          question: 'Can I personalize my jersey?',
          answer:
            'If a product offers printing, select custom or player printing on the product page. The bag displays the exact print details and fee.',
          linkLabel: '',
          linkHref: '',
          keywords: 'custom print name number',
          visible: true,
          order: 0,
        },
      ],
    },
  ];
}

export function initialStorefrontCmsState(): StorefrontCmsState {
  const now = '2026-11-30T00:00:00.000Z';
  const sections = defaultHomepageSections();
  const nav = defaultNavigation(now);
  return {
    revision: 0,
    sequence: 1002,
    homepageDraft: {
      sections: structuredClone(sections),
      updatedAt: now,
      hasUnpublishedChanges: false,
    },
    homepagePublished: {
      sections: structuredClone(sections),
      publishedAt: now,
      revisionReference: 'REV-1001',
    },
    banners: [
      {
        id: 'banner-hero-main',
        name: 'Homepage Editorial Hero',
        type: 'homepage-hero',
        placement: 'Homepage top hero',
        desktopImage: '/images/campaign/hero-editorial.webp',
        tabletImage: '',
        mobileImage: '/images/campaign/hero-editorial-mobile.webp',
        alt: 'Galatasaray supporters wearing red and orange striped jerseys on a city street',
        focalPoint: { x: 50, y: 50 },
        eyebrow: '',
        headline: 'Own the Glory.',
        description: 'Your club. Your colours. Your story.',
        buttonLabel: 'Shop Collections',
        buttonHref: '/collections',
        campaignId: '',
        collectionId: 'clubs',
        status: 'published',
        startAt: null,
        endAt: null,
        updatedAt: now,
      },
      {
        id: 'banner-promo-main',
        name: 'National Teams Promotional Banner',
        type: 'promotional',
        placement: 'Homepage lower feature',
        desktopImage: '/images/campaign/promo.webp',
        tabletImage: '',
        mobileImage: '/images/storefront/promo.webp',
        alt: 'A studio display of national team football jerseys in rows',
        focalPoint: { x: 50, y: 50 },
        eyebrow: '',
        headline: 'The Game Never Stops.',
        description: 'Find your colours for matchday and beyond.',
        buttonLabel: 'Shop National Teams',
        buttonHref: '/shop/national-teams',
        campaignId: 'camp-season-kickoff',
        collectionId: 'national',
        status: 'published',
        startAt: null,
        endAt: null,
        updatedAt: now,
      },
    ],
    announcements: [],
    media: defaultBundledMedia(now),
    pages: defaultPages(now),
    redirects: [],
    faqs: defaultFaqs(),
    sizeGuides: [],
    navigationDraft: structuredClone(nav),
    navigationPublished: structuredClone(nav),
    hasNavigationDraft: false,
    seo: {
      storeName: 'JerseyTZ',
      defaultTitle: 'JerseyTZ | Football Jerseys in Tanzania',
      titleTemplate: '%s | JerseyTZ',
      defaultDescription: 'Explore national team, club and retro football jerseys at JerseyTZ.',
      defaultSocialImage: '/images/campaign/hero-editorial.webp',
      canonicalOrigin: '',
      allowIndexing: true,
      overrides: [],
      updatedAt: now,
    },
    settings: {
      storeName: 'JerseyTZ',
      tagline: 'Football jerseys for Tanzania.',
      utilityTagline: 'Football jerseys in Tanzania',
      logoPrimary: 'JERSEY',
      logoAccent: 'TZ',
      faviconKey: '/icon.svg',
      contactEmail: '',
      contactPhone: '',
      whatsappPhone: '',
      socialLinks: { instagram: '', x: '', tiktok: '', facebook: '' },
      footerCopyright: '© JerseyTZ',
      defaultSocialImage: '/images/campaign/hero-editorial.webp',
      announcementMode: 'highest-priority',
      timezone: 'Africa/Dar_es_Salaam',
      updatedAt: now,
    },
    revisions: [
      {
        id: 'rev-init',
        reference: 'REV-1001',
        contentType: 'homepage',
        contentId: 'homepage',
        contentName: 'Storefront Homepage',
        summary: 'Initial migrated JerseyTZ homepage configuration.',
        createdAt: now,
        publishedAt: now,
        actor: 'System migration',
        payload: structuredClone(sections),
      },
    ],
  };
}

export type MediaUsageRef = {
  entityType: string;
  entityId: string;
  label: string;
};

export function findMediaUsages(
  key: string,
  catalogue: Catalogue,
  cms: StorefrontCmsState,
): MediaUsageRef[] {
  const refs: MediaUsageRef[] = [];
  for (const p of catalogue.products) {
    if (p.media.some(m => m.key === key))
      refs.push({ entityType: 'Product', entityId: p.id, label: p.name });
  }
  for (const c of catalogue.collections) {
    if (c.image?.key === key)
      refs.push({ entityType: 'Collection', entityId: c.id, label: c.name });
  }
  for (const t of catalogue.teams) {
    if (t.image?.key === key) refs.push({ entityType: 'Team', entityId: t.id, label: t.name });
  }
  for (const b of catalogue.brands) {
    if (b.image?.key === key) refs.push({ entityType: 'Brand', entityId: b.id, label: b.name });
  }
  for (const banner of cms.banners) {
    if (banner.desktopImage === key || banner.tabletImage === key || banner.mobileImage === key) {
      refs.push({ entityType: 'Banner', entityId: banner.id, label: banner.name });
    }
  }
  for (const sec of [...cms.homepagePublished.sections, ...cms.homepageDraft.sections]) {
    if (
      (sec.type === 'hero' || sec.type === 'promo-banner') &&
      (sec.desktopImage === key || sec.mobileImage === key)
    ) {
      if (!refs.some(r => r.entityType === 'Homepage section' && r.entityId === sec.id)) {
        refs.push({
          entityType: 'Homepage section',
          entityId: sec.id,
          label: `${sec.type} (${sec.id})`,
        });
      }
    }
  }
  for (const page of cms.pages) {
    const inBlocks = [...page.blocks, ...page.draftBlocks].some(
      b => b.type === 'image' && b.src === key,
    );
    if (page.featuredImage === key || inBlocks) {
      refs.push({ entityType: 'Page', entityId: page.id, label: page.title });
    }
  }
  if (cms.seo.defaultSocialImage === key || cms.settings.defaultSocialImage === key) {
    refs.push({
      entityType: 'SEO / Storefront Settings',
      entityId: 'seo',
      label: 'Default social sharing image',
    });
  }
  return refs;
}

export type CmsDiagnosticIssue = {
  id: string;
  severity: 'review' | 'notice';
  title: string;
  description: string;
  href: string;
};

export function diagnoseStorefrontIssues(
  cms: StorefrontCmsState,
  catalogue: Catalogue,
  marketing: MarketingState,
  nowIso = new Date().toISOString(),
): CmsDiagnosticIssue[] {
  const issues: CmsDiagnosticIssue[] = [];
  const validAssetKeys = new Set([
    ...cms.media.map(m => m.key),
    ...catalogue.products.flatMap(p => p.media.map(m => m.key)),
  ]);

  // 1. Scheduled content awaiting activation
  const scheduledBanners = cms.banners.filter(
    b => b.status === 'published' && b.startAt && Date.parse(b.startAt) > Date.parse(nowIso),
  ).length;
  const scheduledAnnouncements = cms.announcements.filter(
    a => a.active && a.startAt && Date.parse(a.startAt) > Date.parse(nowIso),
  ).length;
  if (scheduledBanners + scheduledAnnouncements > 0) {
    issues.push({
      id: 'cms-scheduled-content',
      severity: 'notice',
      title: 'Scheduled storefront content queued',
      description: `${scheduledBanners + scheduledAnnouncements} scheduled banner or announcement item(s) awaiting start time`,
      href: '/admin/storefront',
    });
  }

  // 2. Invalid banner image references
  const brokenBanners = cms.banners.filter(
    b =>
      b.status === 'published' &&
      b.desktopImage &&
      !b.desktopImage.startsWith('/catalogue-media/') &&
      !validAssetKeys.has(b.desktopImage),
  );
  if (brokenBanners.length > 0) {
    issues.push({
      id: 'cms-broken-banners',
      severity: 'review',
      title: 'Invalid banner media references',
      description: `${brokenBanners.length} published banner(s) reference missing media assets`,
      href: '/admin/storefront/banners',
    });
  }

  // 3. Expired campaigns still linked in active homepage sections
  const expiredCampaignSections = cms.homepagePublished.sections.filter(sec => {
    if (!sec.visible || sec.type !== 'promo-banner' || !sec.campaignId) return false;
    const camp = marketing.campaigns.find(c => c.id === sec.campaignId);
    if (!camp) return true;
    const st = effectiveCampaignStatus(camp, nowIso);
    return st === 'completed' || st === 'archived';
  });
  if (expiredCampaignSections.length > 0) {
    issues.push({
      id: 'cms-expired-campaign-sections',
      severity: 'review',
      title: 'Expired campaign in homepage section',
      description: `${expiredCampaignSections.length} visible homepage promo section(s) reference an ended campaign`,
      href: '/admin/storefront/homepage',
    });
  }

  // 4. Broken navigation destinations (pointing to unpublished/archived custom pages)
  const allPubNav = [
    ...cms.navigationPublished.headerMain,
    ...cms.navigationPublished.headerUtility,
    ...cms.navigationPublished.footerColumns.flatMap(c => c.items),
  ];
  const brokenNav = allPubNav.filter(item => {
    if (!item.visible || item.itemType !== 'page' || !item.href.startsWith('/')) return false;
    const slug = item.href.slice(1).split('#')[0];
    const page = cms.pages.find(p => p.slug === slug);
    return !!page && page.status !== 'published';
  });
  if (brokenNav.length > 0) {
    issues.push({
      id: 'cms-broken-nav',
      severity: 'review',
      title: 'Navigation links to unpublished page',
      description: `${brokenNav.length} active menu item(s) point to a draft or archived page`,
      href: '/admin/storefront/navigation',
    });
  }

  return issues;
}
