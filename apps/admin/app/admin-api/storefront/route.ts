import { requireAdminPreview } from '../../../lib/access';
import { catalogueDirectory, localRepository } from '../../../lib/catalogue/repository';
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

export async function GET() {
  requireAdminPreview('cms:read');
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
    const body = JSON.parse(raw) as { action?: string; revision?: number; payload?: Record<string, unknown> };

    const action = body.action ?? '';
    if (action === 'publish-homepage') {
      requireAdminPreview('cms:publish');
    } else if (action === 'register-media' || action === 'update-media' || action === 'delete-media') {
      requireAdminPreview('media:write');
    } else if (action === 'save-seo') {
      requireAdminPreview('seo:write');
    } else {
      requireAdminPreview('cms:write');
    }

    const dir = catalogueDirectory(process.cwd());
    const repo = localStorefrontRepository(dir);
    const catalogue = await localRepository(dir).read();
    const revision = Number(body.revision ?? 0);

    const result = await repo.mutate(revision, state => {
      switch (action) {
        case 'save-homepage-draft': {
          const sections = body.payload?.sections as Parameters<typeof saveHomepageDraft>[1];
          return { state: saveHomepageDraft(state, sections, catalogue) };
        }
        case 'restore-homepage-defaults': {
          return { state: restoreHomepageDefaultDraft(state) };
        }
        case 'publish-homepage': {
          const pub = publishHomepageDraft(state, catalogue, String(body.payload?.summary ?? 'Published homepage changes'));
          return { state: pub.state, meta: { revision: pub.revision } };
        }
        case 'save-banner': {
          const saved = saveBanner(state, body.payload as unknown as Parameters<typeof saveBanner>[1]);
          return { state: saved.state, meta: { banner: saved.banner } };
        }
        case 'duplicate-banner': {
          const dup = duplicateBanner(state, String(body.payload?.bannerId ?? ''));
          return { state: dup.state, meta: { banner: dup.banner } };
        }
        case 'save-announcement': {
          const saved = saveAnnouncement(state, body.payload as unknown as Parameters<typeof saveAnnouncement>[1]);
          return { state: saved.state, meta: { announcement: saved.announcement } };
        }
        case 'delete-announcement': {
          return { state: deleteAnnouncement(state, String(body.payload?.announcementId ?? '')) };
        }
        case 'register-media': {
          const reg = registerMediaAsset(state, body.payload as unknown as Parameters<typeof registerMediaAsset>[1]);
          return { state: reg.state, meta: { asset: reg.asset } };
        }
        case 'update-media': {
          const upd = updateMediaAssetMeta(state, String(body.payload?.assetId ?? ''), body.payload as unknown as Parameters<typeof updateMediaAssetMeta>[2]);
          return { state: upd.state, meta: { asset: upd.asset } };
        }
        case 'delete-media': {
          return { state: deleteMediaAsset(state, catalogue, String(body.payload?.assetId ?? '')) };
        }
        case 'save-page': {
          const p = body.payload as unknown as Parameters<typeof saveContentPage>[1];
          if (p.publishNow || p.status === 'published') requireAdminPreview('cms:publish');
          const saved = saveContentPage(state, p);
          return { state: saved.state, meta: { page: saved.page } };
        }
        case 'duplicate-page': {
          const dup = duplicateContentPage(state, String(body.payload?.pageId ?? ''));
          return { state: dup.state, meta: { page: dup.page } };
        }
        case 'save-faqs': {
          const faqs = body.payload?.faqs as Parameters<typeof saveFaqs>[1];
          return { state: saveFaqs(state, faqs) };
        }
        case 'save-size-guide': {
          const saved = saveSizeGuide(state, body.payload as unknown as Parameters<typeof saveSizeGuide>[1]);
          return { state: saved.state, meta: { chart: saved.chart } };
        }
        case 'delete-size-guide': {
          return { state: deleteSizeGuide(state, String(body.payload?.chartId ?? '')) };
        }
        case 'save-navigation': {
          const publishNow = !!body.payload?.publishNow;
          if (publishNow) requireAdminPreview('cms:publish');
          return {
            state: saveNavigation(
              state,
              body.payload?.navigation as Parameters<typeof saveNavigation>[1],
              publishNow,
            ),
          };
        }
        case 'save-seo': {
          return { state: saveSeoConfig(state, body.payload as unknown as Parameters<typeof saveSeoConfig>[1]) };
        }
        case 'save-settings': {
          return { state: saveStorefrontSettings(state, body.payload as unknown as Parameters<typeof saveStorefrontSettings>[1]) };
        }
        case 'restore-revision': {
          const res = restoreRevisionAsDraft(state, String(body.payload?.revisionId ?? ''));
          return { state: res.state, meta: { restoredType: res.restoredType } };
        }
        default:
          throw new StorefrontCmsError('Unsupported storefront CMS action.', 400);
      }
    });

    return Response.json(result);
  } catch (error) {
    if (error instanceof StorefrontCmsError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Unable to save storefront CMS changes.' }, { status: 500 });
  }
}
