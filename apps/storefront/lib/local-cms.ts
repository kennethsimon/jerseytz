import 'server-only';
import { cache } from 'react';
import { connection } from 'next/server';
import { storefrontCatalogueDirectory } from './local-catalogue';
import { localStorefrontRepository } from '../../admin/lib/storefront/repository';
import { localMarketingRepository } from '../../admin/lib/marketing/repository';
import { localOrdersRepository } from '../../admin/lib/orders/repository';
import {
  isScheduleActive,
  resolveActiveAnnouncements,
  type Announcement,
  type ContentPage,
  type FaqCategoryRecord,
  type HomepageSection,
  type NavigationConfig,
  type PageRedirect,
  type SeoConfig,
  type SizeChartRecord,
  type StorefrontSettings,
} from '../../admin/lib/storefront/model';
import { effectiveFlashSaleStatus, type FlashSale } from '../../admin/lib/marketing/model';
import { toPublicStoreConfiguration, type PublicStoreConfiguration } from '../../admin/lib/settings/model';
import { localSettingsRepository } from '../../admin/lib/settings/repository';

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

/**
 * Server-side published storefront CMS reader.
 * Strictly projects ONLY published content (never exposes drafts, revisions, or subscriber PII).
 */
export const readPublicStorefrontCms = cache(async (): Promise<PublicStorefrontCms | undefined> => {
  if (process.env.NODE_ENV !== 'development') return undefined;
  await connection();
  const dir = storefrontCatalogueDirectory();
  const [cms, marketing, orders, sysSettings] = await Promise.all([
    localStorefrontRepository(dir).read(),
    localMarketingRepository(dir).read(),
    localOrdersRepository(dir).read(),
    localSettingsRepository(dir).read(),
  ]);
  const publicStoreConfig = toPublicStoreConfiguration(sysSettings);

  const nowIso = new Date().toISOString();
  const visiblePublishedSections = cms.homepagePublished.sections.filter(sec => {
    if (!sec.visible) return false;
    if (sec.type === 'newsletter' && !publicStoreConfig.features.newsletter) return false;
    if (sec.type === 'flash-sale' && !publicStoreConfig.features.flashSales) return false;
    if (sec.type === 'hero' || sec.type === 'promo-banner') {
      return isScheduleActive(sec.startAt, sec.endAt, nowIso);
    }
    return true;
  });

  // Compute verified best-selling product IDs from actual paid non-cancelled orders
  const salesByProduct = new Map<string, number>();
  for (const order of orders.orders) {
    if (order.status !== 'cancelled' && order.paymentStatus === 'paid') {
      for (const item of order.items) {
        salesByProduct.set(item.snapshot.productId, (salesByProduct.get(item.snapshot.productId) ?? 0) + item.quantity);
      }
    }
  }
  const bestSellerProductIds = [...salesByProduct.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  const publishedPages = cms.pages
    .filter(p => p.status === 'published' && isScheduleActive(p.publishAt, null, nowIso))
    .map(p => ({ ...p, draftBlocks: [] }));

  return {
    sections: visiblePublishedSections,
    announcements: resolveActiveAnnouncements(cms, nowIso),
    navigation: cms.navigationPublished,
    settings: cms.settings,
    seo: cms.seo,
    pages: publishedPages,
    redirects: cms.redirects,
    faqs: cms.faqs.filter(c => c.visible).map(c => ({ ...c, entries: c.entries.filter(e => e.visible) })),
    sizeGuides: cms.sizeGuides.filter(g => g.visible),
    activeFlashSales: publicStoreConfig.features.flashSales
      ? marketing.flashSales.filter(f => effectiveFlashSaleStatus(f, nowIso) === 'active')
      : [],
    bestSellerProductIds,
    uploadedMediaKeys: cms.media.filter(m => !m.isBundled).map(m => m.key),
    storeConfig: publicStoreConfig,
  };
});
