import {
  announcementTreatments,
  assertPlainObject,
  isPlainObject,
  PayloadValidationError,
  readBoolean,
  readOptionalNullableString,
  readOptionalString,
  readRequiredString,
  readSafeInteger,
  type AnnouncementTreatment,
  type ContentBlock,
  type ContentPage,
  type EntitySeoOverride,
  type FaqCategoryRecord,
  type GranularPermission,
  type HomepageSection,
  type NavigationConfig,
  type SeoConfig,
  type SizeChartRecord,
  type StorefrontSettings,
} from '@jerseytz/contracts';
import { authorizeStaffApi, parseAdminMutationEnvelope } from '../../../lib/api-guard';
import { catalogueDirectory, localRepository } from '../../../lib/catalogue/repository';
import {
  bannerTypes,
  mediaCategories,
  type Banner,
  type BannerType,
  type MediaCategory,
} from '../../../lib/storefront/model';
import {
  deleteAnnouncement,
  deleteMediaAsset,
  deleteSizeGuide,
  duplicateBanner,
  duplicateContentPage,
  publishHomepageDraft,
  registerMediaAsset,
  restoreHomepageDefaultDraft,
  restoreRevisionAsDraft,
  saveAnnouncement,
  saveBanner,
  saveContentPage,
  saveFaqs,
  saveHomepageDraft,
  saveNavigation,
  saveSeoConfig,
  saveSizeGuide,
  saveStorefrontSettings,
  StorefrontCmsError,
  updateMediaAssetMeta,
} from '../../../lib/storefront/operations';
import { localStorefrontRepository } from '../../../lib/storefront/repository';

function parseBannerPayload(
  payload: Record<string, unknown>,
): Partial<Banner> & { name: string; type: BannerType } {
  const typeRaw = readRequiredString(payload, 'type', 40);
  if (!bannerTypes.some(([id]) => id === typeRaw)) {
    throw new PayloadValidationError('Invalid banner type.', 'type');
  }
  const statusRaw = payload.status;
  const status: Banner['status'] =
    statusRaw === 'published' || statusRaw === 'archived' ? statusRaw : 'draft';
  const fp = isPlainObject(payload.focalPoint) ? payload.focalPoint : {};

  return {
    ...(typeof payload.id === 'string' && payload.id.trim() ? { id: payload.id.trim() } : {}),
    name: readRequiredString(payload, 'name', 120),
    type: typeRaw as BannerType,
    placement: readOptionalString(payload, 'placement', 'Storefront', 120),
    desktopImage: readOptionalString(payload, 'desktopImage', '', 500),
    tabletImage: readOptionalString(payload, 'tabletImage', '', 500),
    mobileImage: readOptionalString(payload, 'mobileImage', '', 500),
    alt: readOptionalString(payload, 'alt', '', 240),
    focalPoint: {
      x: typeof fp.x === 'number' && Number.isFinite(fp.x) ? fp.x : 50,
      y: typeof fp.y === 'number' && Number.isFinite(fp.y) ? fp.y : 50,
    },
    eyebrow: readOptionalString(payload, 'eyebrow', '', 80),
    headline: readOptionalString(payload, 'headline', '', 180),
    description: readOptionalString(payload, 'description', '', 400),
    buttonLabel: readOptionalString(payload, 'buttonLabel', '', 60),
    buttonHref: readOptionalString(payload, 'buttonHref', '/shop', 500),
    campaignId: readOptionalString(payload, 'campaignId', '', 80),
    collectionId: readOptionalString(payload, 'collectionId', '', 80),
    status,
    startAt: readOptionalNullableString(payload, 'startAt', 64),
    endAt: readOptionalNullableString(payload, 'endAt', 64),
  };
}

function parseAnnouncementPayload(payload: Record<string, unknown>) {
  const treatmentRaw = readOptionalString(payload, 'treatment', 'dark', 30);
  if (!announcementTreatments.some(([id]) => id === treatmentRaw)) {
    throw new PayloadValidationError('Invalid announcement treatment.', 'treatment');
  }
  return {
    ...(typeof payload.id === 'string' && payload.id.trim() ? { id: payload.id.trim() } : {}),
    name: readRequiredString(payload, 'name', 100),
    message: readRequiredString(payload, 'message', 220),
    linkLabel: readOptionalString(payload, 'linkLabel', '', 50),
    linkHref: readOptionalString(payload, 'linkHref', '', 500),
    treatment: treatmentRaw as AnnouncementTreatment,
    startAt: readOptionalNullableString(payload, 'startAt', 64),
    endAt: readOptionalNullableString(payload, 'endAt', 64),
    priority: readSafeInteger(payload, 'priority', { min: -100, max: 1000, fallback: 1 }),
    active: readBoolean(payload, 'active', true),
  };
}

function parseMediaCategory(raw: unknown): MediaCategory {
  if (typeof raw === 'string' && mediaCategories.some(([id]) => id === raw)) {
    return raw as MediaCategory;
  }
  throw new PayloadValidationError('Invalid media category.', 'category');
}

function parseRegisterMediaPayload(payload: Record<string, unknown>) {
  return {
    key: readRequiredString(payload, 'key', 256),
    filename: readRequiredString(payload, 'filename', 256),
    mimeType: readRequiredString(payload, 'mimeType', 80),
    bytes: readSafeInteger(payload, 'bytes', { min: 1, max: 20_000_000 }),
    width:
      typeof payload.width === 'number' && Number.isSafeInteger(payload.width)
        ? payload.width
        : null,
    height:
      typeof payload.height === 'number' && Number.isSafeInteger(payload.height)
        ? payload.height
        : null,
    alt: readOptionalString(payload, 'alt', '', 240),
    category: parseMediaCategory(payload.category),
  };
}

function parseContentPagePayload(payload: Record<string, unknown>) {
  if (!Array.isArray(payload.blocks)) {
    throw new PayloadValidationError('Field "blocks" must be an array.', 'blocks');
  }
  const pageTypeRaw = payload.pageType;
  const pageType: ContentPage['pageType'] | undefined =
    pageTypeRaw === 'policy' ||
    pageTypeRaw === 'support' ||
    pageTypeRaw === 'editorial' ||
    pageTypeRaw === 'custom'
      ? pageTypeRaw
      : undefined;
  const statusRaw = payload.status;
  const status: ContentPage['status'] | undefined =
    statusRaw === 'draft' || statusRaw === 'published' || statusRaw === 'archived'
      ? statusRaw
      : undefined;

  return {
    ...(typeof payload.id === 'string' && payload.id.trim() ? { id: payload.id.trim() } : {}),
    slug: readRequiredString(payload, 'slug', 120),
    title: readRequiredString(payload, 'title', 160),
    kicker: readOptionalString(payload, 'kicker', 'Information', 80),
    shortDescription: readOptionalString(payload, 'shortDescription', '', 400),
    notice: readOptionalString(payload, 'notice', '', 400),
    featuredImage: readOptionalString(payload, 'featuredImage', '', 500),
    pageType,
    seoTitle: readOptionalString(payload, 'seoTitle', '', 160),
    seoDescription: readOptionalString(payload, 'seoDescription', '', 320),
    publishAt: readOptionalNullableString(payload, 'publishAt', 64),
    blocks: payload.blocks as ContentBlock[],
    publishNow: readBoolean(payload, 'publishNow', false),
    status,
  };
}

function parseSizeGuidePayload(
  payload: Record<string, unknown>,
): Omit<SizeChartRecord, 'id' | 'updatedAt'> & { id?: string } {
  if (!Array.isArray(payload.rows)) {
    throw new PayloadValidationError('Field "rows" must be an array.', 'rows');
  }
  const rows = payload.rows.map(row => {
    const obj = assertPlainObject(row, 'Size row');
    return {
      size: readRequiredString(obj, 'size', 20),
      chest: readRequiredString(obj, 'chest', 40),
      waist: readOptionalString(obj, 'waist', '', 40),
      length: readOptionalString(obj, 'length', '', 40),
    };
  });
  return {
    ...(typeof payload.id === 'string' && payload.id.trim() ? { id: payload.id.trim() } : {}),
    brand: readRequiredString(payload, 'brand', 80),
    audience: payload.audience === 'youth' ? 'youth' : 'adult',
    edition: readRequiredString(payload, 'edition', 120),
    unit: payload.unit === 'in' ? 'in' : 'cm',
    source: readRequiredString(payload, 'source', 500),
    fitGuidance: readOptionalString(payload, 'fitGuidance', '', 320),
    visible: readBoolean(payload, 'visible', true),
    rows,
  };
}

function parseSeoPayload(payload: Record<string, unknown>): Omit<SeoConfig, 'updatedAt'> {
  const overridesRaw = payload.overrides;
  if (overridesRaw !== undefined && !Array.isArray(overridesRaw)) {
    throw new PayloadValidationError('Field "overrides" must be an array.', 'overrides');
  }
  return {
    storeName: readRequiredString(payload, 'storeName', 100),
    defaultTitle: readRequiredString(payload, 'defaultTitle', 140),
    titleTemplate: readOptionalString(payload, 'titleTemplate', '%s | JerseyTZ', 140),
    defaultDescription: readOptionalString(payload, 'defaultDescription', '', 320),
    defaultSocialImage: readOptionalString(payload, 'defaultSocialImage', '', 500),
    canonicalOrigin: readOptionalString(payload, 'canonicalOrigin', '', 500),
    allowIndexing: readBoolean(payload, 'allowIndexing', true),
    overrides: ((overridesRaw ?? []) as EntitySeoOverride[]),
  };
}

function parseStorefrontSettingsPayload(
  payload: Record<string, unknown>,
): Omit<StorefrontSettings, 'updatedAt'> {
  const social = isPlainObject(payload.socialLinks) ? payload.socialLinks : {};
  return {
    storeName: readRequiredString(payload, 'storeName', 100),
    tagline: readOptionalString(payload, 'tagline', '', 200),
    utilityTagline: readOptionalString(payload, 'utilityTagline', '', 200),
    logoPrimary: readOptionalString(payload, 'logoPrimary', 'JERSEYTZ', 60),
    logoAccent: readOptionalString(payload, 'logoAccent', '.', 20),
    faviconKey: readOptionalString(payload, 'faviconKey', '', 500),
    contactEmail: readOptionalString(payload, 'contactEmail', '', 254),
    contactPhone: readOptionalString(payload, 'contactPhone', '', 40),
    whatsappPhone: readOptionalString(payload, 'whatsappPhone', '', 40),
    socialLinks: {
      instagram: readOptionalString(social, 'instagram', '', 500),
      x: readOptionalString(social, 'x', '', 500),
      tiktok: readOptionalString(social, 'tiktok', '', 500),
      facebook: readOptionalString(social, 'facebook', '', 500),
    },
    footerCopyright: readOptionalString(payload, 'footerCopyright', '', 200),
    defaultSocialImage: readOptionalString(payload, 'defaultSocialImage', '', 500),
    announcementMode:
      payload.announcementMode === 'rotate' ? 'rotate' : 'highest-priority',
    timezone: readOptionalString(payload, 'timezone', 'Africa/Dar_es_Salaam', 80),
  };
}

function requiredPermissionsForCmsAction(
  action: string,
  payload: Record<string, unknown>,
): readonly GranularPermission[] {
  switch (action) {
    case 'publish-homepage':
      return ['cms.publish'];
    case 'restore-revision':
      return ['cms.restore_revision'];
    case 'register-media':
    case 'update-media':
      return ['media.upload', 'cms.edit'];
    case 'delete-media':
      return ['media.delete'];
    case 'save-page':
      return payload.publishNow === true || payload.status === 'published'
        ? ['cms.publish']
        : ['cms.edit'];
    case 'save-navigation':
      return payload.publishNow === true ? ['cms.publish'] : ['cms.edit'];
    case 'save-banner':
      return payload.status === 'published' ? ['cms.publish', 'cms.edit'] : ['cms.edit'];
    default:
      return ['cms.edit'];
  }
}

export async function GET() {
  const guard = await authorizeStaffApi(['cms.read']);
  if (!guard.ok) return guard.response;

  const dir = catalogueDirectory(process.cwd());
  const state = await localStorefrontRepository(dir).read();
  return Response.json(state);
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  try {
    const raw = await request.text();
    if (raw.length > 512_000) return Response.json({ error: 'Payload too large.' }, { status: 413 });
    const { action, revision, payload } = parseAdminMutationEnvelope(raw);

    const guard = await authorizeStaffApi(requiredPermissionsForCmsAction(action, payload));
    if (!guard.ok) return guard.response;

    const dir = catalogueDirectory(process.cwd());
    const repo = localStorefrontRepository(dir);
    const catalogue = await localRepository(dir).read();

    const result = await repo.mutate(revision, state => {
      switch (action) {
        case 'save-homepage-draft': {
          if (!Array.isArray(payload.sections)) {
            throw new PayloadValidationError('Field "sections" must be an array.', 'sections');
          }
          return {
            state: saveHomepageDraft(state, payload.sections as HomepageSection[], catalogue),
          };
        }
        case 'restore-homepage-defaults':
          return { state: restoreHomepageDefaultDraft(state) };
        case 'publish-homepage': {
          const pub = publishHomepageDraft(
            state,
            catalogue,
            readOptionalString(payload, 'summary', 'Published homepage changes', 240),
            guard.ctx.actor.name,
          );
          return { state: pub.state, meta: { revision: pub.revision } };
        }
        case 'save-banner': {
          const parsedBanner = parseBannerPayload(payload);
          if (parsedBanner.status === 'published' && !guard.ctx.permissionsSet.has('cms.publish')) {
            throw new StorefrontCmsError(
              'Insufficient permission: cms.publish is required to publish banners.',
              403,
            );
          }
          const saved = saveBanner(state, parsedBanner);
          return { state: saved.state, meta: { banner: saved.banner } };
        }
        case 'duplicate-banner': {
          const dup = duplicateBanner(state, readRequiredString(payload, 'bannerId', 80));
          return { state: dup.state, meta: { banner: dup.banner } };
        }
        case 'save-announcement': {
          const saved = saveAnnouncement(state, parseAnnouncementPayload(payload));
          return { state: saved.state, meta: { announcement: saved.announcement } };
        }
        case 'delete-announcement':
          return {
            state: deleteAnnouncement(state, readRequiredString(payload, 'announcementId', 80)),
          };
        case 'register-media': {
          const reg = registerMediaAsset(state, parseRegisterMediaPayload(payload));
          return { state: reg.state, meta: { asset: reg.asset } };
        }
        case 'update-media': {
          const upd = updateMediaAssetMeta(state, readRequiredString(payload, 'assetId', 80), {
            alt: readRequiredString(payload, 'alt', 240),
            category: parseMediaCategory(payload.category),
          });
          return { state: upd.state, meta: { asset: upd.asset } };
        }
        case 'delete-media':
          return {
            state: deleteMediaAsset(
              state,
              catalogue,
              readRequiredString(payload, 'assetId', 80),
            ),
          };
        case 'save-page': {
          const saved = saveContentPage(state, parseContentPagePayload(payload));
          return { state: saved.state, meta: { page: saved.page } };
        }
        case 'duplicate-page': {
          const dup = duplicateContentPage(state, readRequiredString(payload, 'pageId', 80));
          return { state: dup.state, meta: { page: dup.page } };
        }
        case 'save-faqs': {
          if (!Array.isArray(payload.faqs)) {
            throw new PayloadValidationError('Field "faqs" must be an array.', 'faqs');
          }
          return { state: saveFaqs(state, payload.faqs as FaqCategoryRecord[]) };
        }
        case 'save-size-guide': {
          const saved = saveSizeGuide(state, parseSizeGuidePayload(payload));
          return { state: saved.state, meta: { chart: saved.chart } };
        }
        case 'delete-size-guide':
          return { state: deleteSizeGuide(state, readRequiredString(payload, 'chartId', 80)) };
        case 'save-navigation': {
          const publishNow = readBoolean(payload, 'publishNow', false);
          const nav = assertPlainObject(payload.navigation, 'navigation') as NavigationConfig;
          return { state: saveNavigation(state, nav, publishNow) };
        }
        case 'save-seo':
          return { state: saveSeoConfig(state, parseSeoPayload(payload)) };
        case 'save-settings':
          return { state: saveStorefrontSettings(state, parseStorefrontSettingsPayload(payload)) };
        case 'restore-revision': {
          const res = restoreRevisionAsDraft(state, readRequiredString(payload, 'revisionId', 80));
          return { state: res.state, meta: { restoredType: res.restoredType } };
        }
        default:
          throw new StorefrontCmsError('Unsupported storefront CMS action.', 400);
      }
    });

    return Response.json(result);
  } catch (error) {
    if (error instanceof PayloadValidationError) {
      return Response.json({ error: error.message, field: error.field }, { status: error.status });
    }
    if (error instanceof StorefrontCmsError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Unable to save storefront CMS changes.' }, { status: 500 });
  }
}
