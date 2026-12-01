import { randomUUID } from 'node:crypto';
import type { Catalogue } from '../catalogue/model.ts';
import {
  announcementTreatments,
  bannerTypes,
  defaultHomepageSections,
  findMediaUsages,
  mediaCategories,
  navItemTypes,
  RESERVED_PAGE_SLUGS,
  sanitizePlainText,
  type Announcement,
  type Banner,
  type BannerType,
  type ContentBlock,
  type ContentPage,
  type ContentRevision,
  type EntitySeoOverride,
  type FaqCategoryRecord,
  type HomepageSection,
  type MediaAsset,
  type MediaCategory,
  type NavigationConfig,
  type NavigationItem,
  type SeoConfig,
  type SizeChartRecord,
  type StorefrontCmsState,
  type StorefrontSettings,
} from './model.ts';

export class StorefrontCmsError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function nextRevisionRef(state: StorefrontCmsState): string {
  state.sequence += 1;
  return `REV-${state.sequence}`;
}

function pushRevision(
  state: StorefrontCmsState,
  entry: Omit<ContentRevision, 'id' | 'reference' | 'createdAt'>,
): ContentRevision {
  const rev: ContentRevision = {
    ...entry,
    id: `rev-${randomUUID().slice(0, 8)}`,
    reference: nextRevisionRef(state),
    createdAt: new Date().toISOString(),
  };
  state.revisions = [rev, ...state.revisions].slice(0, 120);
  return rev;
}

export function validateSafeHref(rawHref: string, allowExternal = true): string {
  const trimmed = rawHref.trim();
  if (!trimmed) throw new StorefrontCmsError('Destination link cannot be empty.');
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    throw new StorefrontCmsError('Unsafe URL scheme rejected.');
  }
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || /[\s<>]/.test(trimmed)) {
      throw new StorefrontCmsError(
        'Internal paths must start with a single "/" and contain no spaces.',
      );
    }
    return trimmed;
  }
  if (!allowExternal) {
    throw new StorefrontCmsError(
      'Destination must be an internal storefront path starting with "/".',
    );
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new StorefrontCmsError('External URLs must use https:// or http://.');
    }
    return trimmed;
  } catch {
    throw new StorefrontCmsError('Enter a valid "/path" or "https://" URL.');
  }
}

function validateSchedulePair(
  startAt: string | null | undefined,
  endAt: string | null | undefined,
  label: string,
) {
  const s = startAt?.trim() ? Date.parse(startAt) : null;
  const e = endAt?.trim() ? Date.parse(endAt) : null;
  if (s !== null && Number.isNaN(s))
    throw new StorefrontCmsError(`Invalid start date for ${label}.`);
  if (e !== null && Number.isNaN(e)) throw new StorefrontCmsError(`Invalid end date for ${label}.`);
  if (s !== null && e !== null && e <= s) {
    throw new StorefrontCmsError(`${label} end date must be after its start date.`);
  }
}

export function validateHomepageSections(
  sections: readonly HomepageSection[],
  catalogue: Catalogue,
  strictPublish = false,
) {
  if (!Array.isArray(sections) || !sections.length) {
    throw new StorefrontCmsError('Homepage must contain at least one section.');
  }
  const seenIds = new Set<string>();
  for (const sec of sections) {
    if (!sec.id || seenIds.has(sec.id))
      throw new StorefrontCmsError('Duplicate or missing homepage section identifier.');
    seenIds.add(sec.id);

    if (sec.type === 'hero') {
      if (strictPublish && sec.visible && !sanitizePlainText(sec.headline)) {
        throw new StorefrontCmsError('Visible hero sections require a headline before publishing.');
      }
      if (sec.primaryHref.trim()) validateSafeHref(sec.primaryHref);
      if (sec.secondaryHref.trim()) validateSafeHref(sec.secondaryHref);
      validateSchedulePair(sec.startAt, sec.endAt, 'Hero banner');
    } else if (sec.type === 'product-showcase') {
      if (strictPublish && sec.visible && !sanitizePlainText(sec.title)) {
        throw new StorefrontCmsError('Product showcase sections require a title.');
      }
      if (sec.linkHref.trim()) validateSafeHref(sec.linkHref);
      if (strictPublish && sec.visible && sec.selectionMode === 'manual') {
        const validCount = sec.productIds.filter((id: string) =>
          catalogue.products.some(p => p.id === id),
        ).length;
        if (validCount === 0)
          throw new StorefrontCmsError(
            `Manual product showcase "${sec.title}" must select at least one valid product.`,
          );
      }
    } else if (sec.type === 'collections') {
      if (strictPublish && sec.visible && sec.collectionIds.length > 0) {
        const missing = sec.collectionIds.filter(
          (id: string) => !catalogue.collections.some(c => c.id === id),
        );
        if (missing.length > 0)
          throw new StorefrontCmsError(
            `Collections section references unknown collection(s): ${missing.join(', ')}.`,
          );
      }
    } else if (sec.type === 'promo-banner') {
      if (sec.buttonHref.trim()) validateSafeHref(sec.buttonHref);
      validateSchedulePair(sec.startAt, sec.endAt, 'Promotional banner section');
    } else if (sec.type === 'featured-teams') {
      if (sec.linkHref.trim()) validateSafeHref(sec.linkHref);
    } else if (sec.type === 'newsletter') {
      if (strictPublish && sec.visible && !sanitizePlainText(sec.consentText)) {
        throw new StorefrontCmsError(
          'Newsletter section requires explicit marketing consent text.',
        );
      }
    }
  }
}

export function saveHomepageDraft(
  current: StorefrontCmsState,
  sections: HomepageSection[],
  catalogue: Catalogue,
): StorefrontCmsState {
  validateHomepageSections(sections, catalogue, false);
  const state = structuredClone(current);
  const cleaned = structuredClone(sections);
  state.homepageDraft = {
    sections: cleaned,
    updatedAt: new Date().toISOString(),
    hasUnpublishedChanges:
      JSON.stringify(cleaned) !== JSON.stringify(state.homepagePublished.sections),
  };
  return state;
}

export function restoreHomepageDefaultDraft(current: StorefrontCmsState): StorefrontCmsState {
  const state = structuredClone(current);
  const defaults = defaultHomepageSections();
  state.homepageDraft = {
    sections: defaults,
    updatedAt: new Date().toISOString(),
    hasUnpublishedChanges:
      JSON.stringify(defaults) !== JSON.stringify(state.homepagePublished.sections),
  };
  return state;
}

export function publishHomepageDraft(
  current: StorefrontCmsState,
  catalogue: Catalogue,
  summary = 'Published homepage configuration',
  actor = 'Local development',
): { state: StorefrontCmsState; revision: ContentRevision } {
  validateHomepageSections(current.homepageDraft.sections, catalogue, true);
  const state = structuredClone(current);
  const now = new Date().toISOString();
  const rev = pushRevision(state, {
    contentType: 'homepage',
    contentId: 'homepage',
    contentName: 'Storefront Homepage',
    summary: sanitizePlainText(summary, 240) || 'Published homepage changes',
    publishedAt: now,
    actor,
    payload: structuredClone(state.homepageDraft.sections),
  });
  state.homepagePublished = {
    sections: structuredClone(state.homepageDraft.sections),
    publishedAt: now,
    revisionReference: rev.reference,
  };
  state.homepageDraft.hasUnpublishedChanges = false;
  state.homepageDraft.updatedAt = now;
  return { state, revision: rev };
}

export function saveBanner(
  current: StorefrontCmsState,
  input: Partial<Banner> & { name: string; type: BannerType },
): { state: StorefrontCmsState; banner: Banner } {
  const name = sanitizePlainText(input.name ?? '', 120);
  if (!name) throw new StorefrontCmsError('Enter an internal banner name.');
  if (!bannerTypes.some(([id]) => id === input.type))
    throw new StorefrontCmsError('Select a valid banner type.');
  const status = input.status ?? 'draft';
  const desktopImage = (input.desktopImage ?? '').trim();
  const alt = sanitizePlainText(input.alt ?? '', 240);
  if (status === 'published') {
    if (!desktopImage)
      throw new StorefrontCmsError('Select a desktop image before publishing this banner.');
    if (!alt)
      throw new StorefrontCmsError(
        'Enter descriptive alternative text before publishing this banner.',
      );
  }
  const buttonHref = input.buttonHref?.trim() ? validateSafeHref(input.buttonHref) : '/shop';
  validateSchedulePair(input.startAt, input.endAt, name);

  const state = structuredClone(current);
  const now = new Date().toISOString();
  const idx = input.id ? state.banners.findIndex(b => b.id === input.id) : -1;
  const prev = idx >= 0 ? state.banners[idx] : undefined;

  const banner: Banner = {
    id: prev?.id ?? (input.id?.trim() || `banner-${randomUUID().slice(0, 8)}`),
    name,
    type: input.type,
    placement: sanitizePlainText(input.placement ?? 'Storefront', 120),
    desktopImage,
    tabletImage: (input.tabletImage ?? '').trim(),
    mobileImage: (input.mobileImage ?? '').trim(),
    alt,
    focalPoint: {
      x: Math.min(100, Math.max(0, Math.round(input.focalPoint?.x ?? 50))),
      y: Math.min(100, Math.max(0, Math.round(input.focalPoint?.y ?? 50))),
    },
    eyebrow: sanitizePlainText(input.eyebrow ?? '', 80),
    headline: sanitizePlainText(input.headline ?? '', 180),
    description: sanitizePlainText(input.description ?? '', 400),
    buttonLabel: sanitizePlainText(input.buttonLabel ?? '', 60),
    buttonHref,
    campaignId: (input.campaignId ?? '').trim(),
    collectionId: (input.collectionId ?? '').trim(),
    status,
    startAt: input.startAt?.trim() ? new Date(input.startAt).toISOString() : null,
    endAt: input.endAt?.trim() ? new Date(input.endAt).toISOString() : null,
    updatedAt: now,
  };

  if (idx >= 0) state.banners[idx] = banner;
  else state.banners.unshift(banner);

  if (status === 'published') {
    pushRevision(state, {
      contentType: 'banner',
      contentId: banner.id,
      contentName: banner.name,
      summary: `Published banner "${banner.name}"`,
      publishedAt: now,
      actor: 'Local development',
      payload: structuredClone(banner),
    });
  }
  return { state, banner };
}

export function duplicateBanner(
  current: StorefrontCmsState,
  bannerId: string,
): { state: StorefrontCmsState; banner: Banner } {
  const src = current.banners.find(b => b.id === bannerId);
  if (!src) throw new StorefrontCmsError('Banner not found.', 404);
  const state = structuredClone(current);
  const copy: Banner = {
    ...structuredClone(src),
    id: `banner-${randomUUID().slice(0, 8)}`,
    name: `${src.name} (Copy)`,
    status: 'draft',
    updatedAt: new Date().toISOString(),
  };
  state.banners.unshift(copy);
  return { state, banner: copy };
}

export function saveAnnouncement(
  current: StorefrontCmsState,
  input: Partial<Announcement> & { name: string; message: string },
): { state: StorefrontCmsState; announcement: Announcement } {
  const name = sanitizePlainText(input.name ?? '', 100);
  const message = sanitizePlainText(input.message ?? '', 220);
  if (!name) throw new StorefrontCmsError('Enter an internal announcement name.');
  if (!message) throw new StorefrontCmsError('Enter an announcement message.');
  const treatment = input.treatment ?? 'dark';
  if (!announcementTreatments.some(([id]) => id === treatment))
    throw new StorefrontCmsError('Select an approved visual treatment.');
  const linkHref = input.linkHref?.trim() ? validateSafeHref(input.linkHref) : '';
  validateSchedulePair(input.startAt, input.endAt, name);

  const state = structuredClone(current);
  const now = new Date().toISOString();
  const idx = input.id ? state.announcements.findIndex(a => a.id === input.id) : -1;
  const prev = idx >= 0 ? state.announcements[idx] : undefined;

  const announcement: Announcement = {
    id: prev?.id ?? (input.id?.trim() || `ann-${randomUUID().slice(0, 8)}`),
    name,
    message,
    linkLabel: sanitizePlainText(input.linkLabel ?? '', 50),
    linkHref,
    treatment,
    startAt: input.startAt?.trim() ? new Date(input.startAt).toISOString() : null,
    endAt: input.endAt?.trim() ? new Date(input.endAt).toISOString() : null,
    priority: Number.isFinite(input.priority) ? Math.round(Number(input.priority)) : 1,
    active: input.active ?? true,
    updatedAt: now,
  };

  if (idx >= 0) state.announcements[idx] = announcement;
  else state.announcements.unshift(announcement);
  return { state, announcement };
}

export function deleteAnnouncement(current: StorefrontCmsState, id: string): StorefrontCmsState {
  const state = structuredClone(current);
  state.announcements = state.announcements.filter(a => a.id !== id);
  return state;
}

export function registerMediaAsset(
  current: StorefrontCmsState,
  input: {
    key: string;
    filename: string;
    mimeType: string;
    bytes: number;
    width?: number | null;
    height?: number | null;
    alt: string;
    category: MediaCategory;
  },
): { state: StorefrontCmsState; asset: MediaAsset } {
  if (!mediaCategories.some(([id]) => id === input.category)) {
    throw new StorefrontCmsError('Select a valid media asset category.');
  }
  const alt = sanitizePlainText(input.alt ?? '', 240);
  if (!alt) throw new StorefrontCmsError('Enter alternative text describing the uploaded image.');
  const state = structuredClone(current);
  const now = new Date().toISOString();
  const urlKey = input.key.startsWith('/') ? input.key : `/catalogue-media/${input.key}`;
  const existing = state.media.find(m => m.key === urlKey);
  if (existing) {
    existing.alt = alt;
    existing.category = input.category;
    existing.updatedAt = now;
    return { state, asset: existing };
  }
  const asset: MediaAsset = {
    id: `med-${randomUUID().slice(0, 8)}`,
    key: urlKey,
    filename: sanitizePlainText(input.filename || input.key, 140),
    mimeType: input.mimeType,
    bytes: input.bytes,
    width: input.width ?? null,
    height: input.height ?? null,
    alt,
    category: input.category,
    isBundled: false,
    createdAt: now,
    updatedAt: now,
  };
  state.media.unshift(asset);
  return { state, asset };
}

export function updateMediaAssetMeta(
  current: StorefrontCmsState,
  assetId: string,
  input: { alt: string; category: MediaCategory },
): { state: StorefrontCmsState; asset: MediaAsset } {
  const state = structuredClone(current);
  const asset = state.media.find(m => m.id === assetId);
  if (!asset) throw new StorefrontCmsError('Media asset not found.', 404);
  const alt = sanitizePlainText(input.alt, 240);
  if (!alt) throw new StorefrontCmsError('Alternative text cannot be empty.');
  if (!mediaCategories.some(([id]) => id === input.category))
    throw new StorefrontCmsError('Invalid media category.');
  asset.alt = alt;
  asset.category = input.category;
  asset.updatedAt = new Date().toISOString();
  return { state, asset };
}

export function deleteMediaAsset(
  current: StorefrontCmsState,
  catalogue: Catalogue,
  assetId: string,
): StorefrontCmsState {
  const asset = current.media.find(m => m.id === assetId);
  if (!asset) throw new StorefrontCmsError('Media asset not found.', 404);
  if (asset.isBundled) {
    throw new StorefrontCmsError('Bundled storefront assets are protected and cannot be deleted.');
  }
  const usages = findMediaUsages(asset.key, catalogue, current);
  if (usages.length > 0) {
    const sample = usages
      .slice(0, 3)
      .map(u => `${u.entityType}: ${u.label}`)
      .join(', ');
    throw new StorefrontCmsError(
      `Cannot delete "${asset.filename}" while it is referenced by ${usages.length} item(s) (${sample}). Replace those references first.`,
    );
  }
  const state = structuredClone(current);
  state.media = state.media.filter(m => m.id !== assetId);
  return state;
}

function sanitizeBlocks(blocks: readonly ContentBlock[]): ContentBlock[] {
  return blocks.map(b => {
    switch (b.type) {
      case 'heading':
        return {
          id: b.id || randomUUID(),
          type: 'heading',
          sectionId:
            sanitizePlainText(b.sectionId || b.text, 60)
              .toLowerCase()
              .replace(/[^a-z0-9-]+/g, '-') || 'section',
          text: sanitizePlainText(b.text, 180),
        };
      case 'paragraph':
        return {
          id: b.id || randomUUID(),
          type: 'paragraph',
          text: sanitizePlainText(b.text, 4000),
        };
      case 'image':
        return {
          id: b.id || randomUUID(),
          type: 'image',
          src: b.src.trim(),
          alt: sanitizePlainText(b.alt, 240),
          caption: sanitizePlainText(b.caption, 240),
        };
      case 'bullet-list':
      case 'numbered-list':
        return {
          id: b.id || randomUUID(),
          type: b.type,
          items: b.items.map(i => sanitizePlainText(i, 500)).filter(Boolean),
        };
      case 'divider':
        return { id: b.id || randomUUID(), type: 'divider' };
      case 'cta':
        return {
          id: b.id || randomUUID(),
          type: 'cta',
          label: sanitizePlainText(b.label, 80),
          href: b.href.trim() ? validateSafeHref(b.href) : '/shop',
          primary: !!b.primary,
        };
      case 'faq-group':
        return { id: b.id || randomUUID(), type: 'faq-group', categoryId: b.categoryId.trim() };
      case 'contact-card':
        return {
          id: b.id || randomUUID(),
          type: 'contact-card',
          heading: sanitizePlainText(b.heading, 120),
          note: sanitizePlainText(b.note, 400),
        };
      case 'table':
        return {
          id: b.id || randomUUID(),
          type: 'table',
          caption: sanitizePlainText(b.caption, 160),
          headers: b.headers.map(h => sanitizePlainText(h, 80)),
          rows: b.rows.map(r => r.map(c => sanitizePlainText(c, 200))),
        };
    }
  });
}

export function saveContentPage(
  current: StorefrontCmsState,
  input: {
    id?: string;
    slug: string;
    title: string;
    kicker?: string;
    shortDescription?: string;
    notice?: string;
    featuredImage?: string;
    pageType?: ContentPage['pageType'];
    seoTitle?: string;
    seoDescription?: string;
    publishAt?: string | null;
    blocks: ContentBlock[];
    publishNow?: boolean;
    status?: ContentPage['status'];
  },
): { state: StorefrontCmsState; page: ContentPage } {
  const title = sanitizePlainText(input.title ?? '', 140);
  if (!title) throw new StorefrontCmsError('Enter a page title.');
  const slug = (input.slug ?? '').trim().toLowerCase().replace(/^\/+/, '');
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) {
    throw new StorefrontCmsError(
      'Page slug must use lowercase letters, numbers and hyphens (e.g. jersey-care-guide).',
    );
  }

  const state = structuredClone(current);
  const idx = input.id ? state.pages.findIndex(p => p.id === input.id) : -1;
  const prev = idx >= 0 ? state.pages[idx] : undefined;

  if (!prev?.isSystemRoute && RESERVED_PAGE_SLUGS.has(slug)) {
    throw new StorefrontCmsError(
      `Slug "/${slug}" is a protected application route. Choose another slug.`,
    );
  }
  if (prev?.isSystemRoute && prev.slug !== slug) {
    throw new StorefrontCmsError(
      `System page "/${prev.slug}" keeps its canonical URL slug so storefront links remain intact.`,
    );
  }
  if (state.pages.some(p => p.id !== prev?.id && p.slug === slug)) {
    throw new StorefrontCmsError(`Another page already uses the slug "/${slug}".`);
  }

  const cleanedBlocks = sanitizeBlocks(input.blocks ?? []);
  const now = new Date().toISOString();
  const publishNow = !!input.publishNow;
  const nextStatus: ContentPage['status'] =
    input.status ?? (publishNow ? 'published' : (prev?.status ?? 'draft'));

  // Record automatic redirect if a published custom page changed its slug
  if (prev && prev.status === 'published' && prev.slug !== slug) {
    state.redirects = [
      { fromSlug: prev.slug, toSlug: slug, createdAt: now },
      ...state.redirects.filter(r => r.fromSlug !== prev.slug && r.fromSlug !== slug),
    ];
  }

  const publishedBlocks = publishNow
    ? structuredClone(cleanedBlocks)
    : (prev?.blocks ?? structuredClone(cleanedBlocks));
  const page: ContentPage = {
    id: prev?.id ?? (input.id?.trim() || `page-${randomUUID().slice(0, 8)}`),
    slug,
    title,
    kicker: sanitizePlainText(input.kicker ?? 'Information', 60) || 'Information',
    shortDescription: sanitizePlainText(input.shortDescription ?? '', 320),
    notice: sanitizePlainText(input.notice ?? '', 320),
    featuredImage: (input.featuredImage ?? '').trim(),
    pageType: input.pageType ?? prev?.pageType ?? 'custom',
    isSystemRoute: prev?.isSystemRoute ?? false,
    status: nextStatus,
    publishAt: input.publishAt?.trim() ? new Date(input.publishAt).toISOString() : null,
    seoTitle: sanitizePlainText(input.seoTitle ?? `${title} | JerseyTZ`, 120),
    seoDescription: sanitizePlainText(input.seoDescription ?? input.shortDescription ?? '', 260),
    blocks: publishedBlocks,
    draftBlocks: cleanedBlocks,
    hasUnpublishedDraft:
      !publishNow && JSON.stringify(cleanedBlocks) !== JSON.stringify(publishedBlocks),
    updatedAt: now,
    publishedAt: publishNow ? now : (prev?.publishedAt ?? null),
  };

  if (idx >= 0) state.pages[idx] = page;
  else state.pages.unshift(page);

  if (publishNow) {
    pushRevision(state, {
      contentType: 'page',
      contentId: page.id,
      contentName: page.title,
      summary: `Published page "/${page.slug}"`,
      publishedAt: now,
      actor: 'Local development',
      payload: structuredClone(page),
    });
  }

  return { state, page };
}

export function duplicateContentPage(
  current: StorefrontCmsState,
  pageId: string,
): { state: StorefrontCmsState; page: ContentPage } {
  const src = current.pages.find(p => p.id === pageId);
  if (!src) throw new StorefrontCmsError('Page not found.', 404);
  const state = structuredClone(current);
  const now = new Date().toISOString();
  const baseSlug = `${src.slug}-copy`;
  let slug = baseSlug;
  let n = 2;
  while (state.pages.some(p => p.slug === slug) || RESERVED_PAGE_SLUGS.has(slug)) {
    slug = `${baseSlug}-${n++}`;
  }
  const copy: ContentPage = {
    ...structuredClone(src),
    id: `page-${randomUUID().slice(0, 8)}`,
    slug,
    title: `${src.title} (Copy)`,
    isSystemRoute: false,
    status: 'draft',
    publishedAt: null,
    hasUnpublishedDraft: true,
    updatedAt: now,
  };
  state.pages.unshift(copy);
  return { state, page: copy };
}

export function saveFaqs(
  current: StorefrontCmsState,
  faqs: FaqCategoryRecord[],
): StorefrontCmsState {
  const state = structuredClone(current);
  state.faqs = faqs.map((cat, cIdx) => ({
    id: cat.id || `faq-cat-${cIdx}`,
    title: sanitizePlainText(cat.title, 100) || 'Topic',
    visible: cat.visible ?? true,
    order: cIdx,
    entries: cat.entries.map((e, eIdx) => {
      const q = sanitizePlainText(e.question, 240);
      const a = sanitizePlainText(e.answer, 2000);
      if (!q || !a)
        throw new StorefrontCmsError('Every FAQ item must include both a question and an answer.');
      return {
        id: e.id || `faq-${randomUUID().slice(0, 6)}`,
        question: q,
        answer: a,
        linkLabel: sanitizePlainText(e.linkLabel ?? '', 80),
        linkHref: e.linkHref?.trim() ? validateSafeHref(e.linkHref) : '',
        keywords: sanitizePlainText(e.keywords ?? '', 160),
        visible: e.visible ?? true,
        order: eIdx,
      };
    }),
  }));
  return state;
}

export function saveSizeGuide(
  current: StorefrontCmsState,
  input: Omit<SizeChartRecord, 'id' | 'updatedAt'> & { id?: string },
): { state: StorefrontCmsState; chart: SizeChartRecord } {
  if (!input.brand?.trim())
    throw new StorefrontCmsError('Select an apparel brand for this size chart.');
  if (!input.edition?.trim())
    throw new StorefrontCmsError('Enter the applicable jersey edition (e.g. Fan Stadium Edition).');
  if (!input.source?.trim())
    throw new StorefrontCmsError('Provide the verified manufacturer chart URL or reference note.');
  const sourceUrl = validateSafeHref(input.source);
  if (!input.rows?.length) throw new StorefrontCmsError('Add at least one size measurement row.');

  const state = structuredClone(current);
  const now = new Date().toISOString();
  const idx = input.id ? state.sizeGuides.findIndex(g => g.id === input.id) : -1;

  const chart: SizeChartRecord = {
    id: idx >= 0 ? state.sizeGuides[idx].id : input.id?.trim() || `sz-${randomUUID().slice(0, 8)}`,
    brand: input.brand.trim(),
    audience: input.audience === 'youth' ? 'youth' : 'adult',
    edition: sanitizePlainText(input.edition, 100),
    unit: input.unit === 'in' ? 'in' : 'cm',
    source: sourceUrl,
    fitGuidance: sanitizePlainText(input.fitGuidance ?? '', 300),
    visible: input.visible ?? true,
    rows: input.rows
      .map(r => ({
        size: sanitizePlainText(r.size, 20),
        chest: sanitizePlainText(r.chest, 40),
        waist: sanitizePlainText(r.waist ?? '', 40),
        length: sanitizePlainText(r.length ?? '', 40),
      }))
      .filter(r => r.size && r.chest),
    updatedAt: now,
  };
  if (!chart.rows.length)
    throw new StorefrontCmsError(
      'Each size row requires at least a size label and chest measurement.',
    );

  if (idx >= 0) state.sizeGuides[idx] = chart;
  else state.sizeGuides.push(chart);
  return { state, chart };
}

export function deleteSizeGuide(current: StorefrontCmsState, id: string): StorefrontCmsState {
  const state = structuredClone(current);
  state.sizeGuides = state.sizeGuides.filter(g => g.id !== id);
  return state;
}

function validateNavigationItems(items: readonly NavigationItem[], label: string) {
  const byId = new Map<string, NavigationItem>();
  for (const item of items) {
    if (!sanitizePlainText(item.label, 80)) {
      throw new StorefrontCmsError(`Every item in ${label} must have a display label.`);
    }
    if (!navItemTypes.some(([t]) => t === item.itemType)) {
      throw new StorefrontCmsError(`Invalid menu item type in ${label}.`);
    }
    validateSafeHref(item.href, item.itemType === 'external');
    byId.set(item.id, item);
  }
  // Prevent circular parent-child hierarchies
  for (const item of items) {
    const visited = new Set<string>([item.id]);
    let currParent = item.parentId;
    while (currParent) {
      if (visited.has(currParent)) {
        throw new StorefrontCmsError(
          `Circular parent-child menu relationship detected on "${item.label}".`,
        );
      }
      visited.add(currParent);
      currParent = byId.get(currParent)?.parentId ?? '';
    }
  }
}

export function saveNavigation(
  current: StorefrontCmsState,
  config: NavigationConfig,
  publishNow = false,
): StorefrontCmsState {
  validateNavigationItems(config.headerMain, 'Header navigation');
  validateNavigationItems(config.headerUtility, 'Header utility links');
  validateNavigationItems(config.mobileLinks, 'Mobile navigation');
  for (const col of config.footerColumns) {
    if (!sanitizePlainText(col.title, 60))
      throw new StorefrontCmsError('Footer column title cannot be empty.');
    validateNavigationItems(col.items, `Footer column "${col.title}"`);
  }

  const state = structuredClone(current);
  const now = new Date().toISOString();
  const cleaned: NavigationConfig = {
    ...structuredClone(config),
    updatedAt: now,
  };
  state.navigationDraft = cleaned;
  if (publishNow) {
    state.navigationPublished = structuredClone(cleaned);
    state.hasNavigationDraft = false;
    pushRevision(state, {
      contentType: 'navigation',
      contentId: 'navigation',
      contentName: 'Header & Footer Navigation',
      summary: 'Published storefront navigation menus',
      publishedAt: now,
      actor: 'Local development',
      payload: structuredClone(cleaned),
    });
  } else {
    state.hasNavigationDraft =
      JSON.stringify(cleaned) !== JSON.stringify(state.navigationPublished);
  }
  return state;
}

export function saveSeoConfig(
  current: StorefrontCmsState,
  input: Omit<SeoConfig, 'updatedAt'>,
): StorefrontCmsState {
  const storeName = sanitizePlainText(input.storeName, 80);
  const defaultTitle = sanitizePlainText(input.defaultTitle, 120);
  if (!storeName || !defaultTitle)
    throw new StorefrontCmsError('Store name and default page title are required.');

  let canonicalOrigin = input.canonicalOrigin.trim();
  if (canonicalOrigin) {
    try {
      const url = new URL(canonicalOrigin);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('protocol');
      canonicalOrigin = url.origin;
    } catch {
      throw new StorefrontCmsError(
        'Canonical storefront URL must be a valid origin (e.g. https://example.co.tz) or left blank.',
      );
    }
  }

  const overrides: EntitySeoOverride[] = (input.overrides ?? [])
    .map(ov => ({
      entityType: ov.entityType,
      entityId: ov.entityId.trim(),
      seoTitle: sanitizePlainText(ov.seoTitle, 120),
      seoDescription: sanitizePlainText(ov.seoDescription, 300),
      ogImage: ov.ogImage.trim(),
      noIndex: !!ov.noIndex,
    }))
    .filter(ov => ov.entityId && (ov.seoTitle || ov.seoDescription || ov.ogImage || ov.noIndex));

  const state = structuredClone(current);
  const now = new Date().toISOString();
  state.seo = {
    storeName,
    defaultTitle,
    titleTemplate: sanitizePlainText(input.titleTemplate || '%s | JerseyTZ', 80),
    defaultDescription: sanitizePlainText(input.defaultDescription, 300),
    defaultSocialImage: input.defaultSocialImage.trim(),
    canonicalOrigin,
    allowIndexing: !!input.allowIndexing,
    overrides,
    updatedAt: now,
  };
  pushRevision(state, {
    contentType: 'seo',
    contentId: 'seo',
    contentName: 'Global & Entity SEO',
    summary: 'Updated storefront SEO configuration',
    publishedAt: now,
    actor: 'Local development',
    payload: structuredClone(state.seo),
  });
  return state;
}

export function saveStorefrontSettings(
  current: StorefrontCmsState,
  input: Omit<StorefrontSettings, 'updatedAt'>,
): StorefrontCmsState {
  const storeName = sanitizePlainText(input.storeName, 80);
  if (!storeName) throw new StorefrontCmsError('Store display name is required.');
  if (input.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail.trim())) {
    throw new StorefrontCmsError('Enter a valid contact email address or leave blank.');
  }
  const socialLinks = {
    instagram: input.socialLinks.instagram.trim()
      ? validateSafeHref(input.socialLinks.instagram)
      : '',
    x: input.socialLinks.x.trim() ? validateSafeHref(input.socialLinks.x) : '',
    tiktok: input.socialLinks.tiktok.trim() ? validateSafeHref(input.socialLinks.tiktok) : '',
    facebook: input.socialLinks.facebook.trim() ? validateSafeHref(input.socialLinks.facebook) : '',
  };

  const state = structuredClone(current);
  const now = new Date().toISOString();
  state.settings = {
    storeName,
    tagline: sanitizePlainText(input.tagline, 140),
    utilityTagline: sanitizePlainText(input.utilityTagline, 120),
    logoPrimary: sanitizePlainText(input.logoPrimary || 'JERSEY', 24),
    logoAccent: sanitizePlainText(input.logoAccent || 'TZ', 12),
    faviconKey: input.faviconKey.trim() || '/icon.svg',
    contactEmail: input.contactEmail.trim(),
    contactPhone: sanitizePlainText(input.contactPhone, 40),
    whatsappPhone: sanitizePlainText(input.whatsappPhone, 40),
    socialLinks,
    footerCopyright: sanitizePlainText(input.footerCopyright || '© JerseyTZ', 120),
    defaultSocialImage: input.defaultSocialImage.trim(),
    announcementMode: input.announcementMode === 'rotate' ? 'rotate' : 'highest-priority',
    timezone: 'Africa/Dar_es_Salaam',
    updatedAt: now,
  };
  pushRevision(state, {
    contentType: 'settings',
    contentId: 'settings',
    contentName: 'Storefront Settings',
    summary: 'Updated general storefront configuration',
    publishedAt: now,
    actor: 'Local development',
    payload: structuredClone(state.settings),
  });
  return state;
}

/**
 * Restores a previous revision strictly as a NEW DRAFT (never silently overwrites published content).
 */
export function restoreRevisionAsDraft(
  current: StorefrontCmsState,
  revisionId: string,
): { state: StorefrontCmsState; restoredType: ContentRevision['contentType'] } {
  const rev = current.revisions.find(r => r.id === revisionId || r.reference === revisionId);
  if (!rev) throw new StorefrontCmsError('Revision not found.', 404);
  const state = structuredClone(current);
  const now = new Date().toISOString();

  if (rev.contentType === 'homepage' && Array.isArray(rev.payload)) {
    const sections = structuredClone(rev.payload as HomepageSection[]);
    state.homepageDraft = {
      sections,
      updatedAt: now,
      hasUnpublishedChanges:
        JSON.stringify(sections) !== JSON.stringify(state.homepagePublished.sections),
    };
  } else if (rev.contentType === 'navigation' && rev.payload && typeof rev.payload === 'object') {
    const nav = structuredClone(rev.payload as NavigationConfig);
    nav.updatedAt = now;
    state.navigationDraft = nav;
    state.hasNavigationDraft = JSON.stringify(nav) !== JSON.stringify(state.navigationPublished);
  } else if (rev.contentType === 'page' && rev.payload && typeof rev.payload === 'object') {
    const snap = structuredClone(rev.payload as ContentPage);
    const page = state.pages.find(p => p.id === rev.contentId);
    if (page) {
      page.draftBlocks = structuredClone(snap.blocks);
      page.hasUnpublishedDraft = JSON.stringify(page.draftBlocks) !== JSON.stringify(page.blocks);
      page.updatedAt = now;
    }
  } else if (rev.contentType === 'banner' && rev.payload && typeof rev.payload === 'object') {
    const snap = structuredClone(rev.payload as Banner);
    const idx = state.banners.findIndex(b => b.id === rev.contentId);
    if (idx >= 0) {
      state.banners[idx] = { ...snap, status: 'draft', updatedAt: now };
    } else {
      state.banners.unshift({ ...snap, status: 'draft', updatedAt: now });
    }
  } else {
    throw new StorefrontCmsError(
      `Revision ${rev.reference} is an audit snapshot and cannot be restored as a draft.`,
    );
  }

  return { state, restoredType: rev.contentType };
}
