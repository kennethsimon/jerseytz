import type { PublicStoreConfiguration } from '../settings/index.ts';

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

export type PageRedirect = {
  fromSlug: string;
  toSlug: string;
  createdAt: string;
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

export type EffectiveFlashSaleStatus = 'scheduled' | 'active' | 'expired' | 'disabled';

export type FlashSale = {
  id: string;
  name: string;
  title: string;
  description: string;
  productIds: string[];
  collectionIds: string[];
  discountId: string;
  startAt: string;
  endAt: string;
  bannerId: string;
  showCountdown: boolean;
  destinationUrl: string;
  maxEligibleQuantity: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type SubscriptionSource = 'storefront-footer' | 'homepage-newsletter' | 'admin-manual';

export type PublicStorefrontCms = {
  sections: HomepageSection[];
  announcements: Announcement[];
  navigation: NavigationConfig;
  settings: StorefrontSettings;
  seo: SeoConfig;
  pages: ContentPage[];
  redirects: PageRedirect[];
  faqs: FaqCategoryRecord[];
  sizeGuides: SizeChartRecord[];
  activeFlashSales: FlashSale[];
  bestSellerProductIds: string[];
  uploadedMediaKeys: string[];
  storeConfig?: PublicStoreConfiguration;
};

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
