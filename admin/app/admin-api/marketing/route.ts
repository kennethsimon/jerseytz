import { requireAdminPreview } from '../../../lib/access';
import { catalogueDirectory } from '../../../lib/catalogue/repository';
import { localCustomersRepository } from '../../../lib/customers/repository';
import {
  deleteFlashSale,
  exportSubscribersCsv,
  MarketingError,
  saveCampaign,
  saveFlashSale,
  setCampaignStatus,
  subscribeNewsletter,
  unsubscribeNewsletter,
} from '../../../lib/marketing/operations';
import { localMarketingRepository } from '../../../lib/marketing/repository';
import { resolveActiveStaffContext } from '../../../lib/settings/server';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const dir = catalogueDirectory(process.cwd());
  if (url.searchParams.get('format') === 'subscribers-csv') {
    requireAdminPreview('subscribers:export');
    const staffCtx = await resolveActiveStaffContext();
    if (!staffCtx.permissionsSet.has('subscribers.export')) {
      return Response.json({ error: 'Insufficient permission: subscribers.export required.' }, { status: 403 });
    }
    const state = await localMarketingRepository(dir).read();
    return new Response(exportSubscribersCsv(state), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="jerseytz-subscribers.csv"',
      },
    });
  }
  requireAdminPreview('marketing:read');
  const state = await localMarketingRepository(dir).read();
  return Response.json(state);
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  try {
    const raw = await request.text();
    if (raw.length > 128_000) return Response.json({ error: 'Payload too large.' }, { status: 413 });
    const body = JSON.parse(raw) as { action?: string; revision?: number; payload?: Record<string, unknown> };
    requireAdminPreview('marketing:write');

    const dir = catalogueDirectory(process.cwd());
    const repo = localMarketingRepository(dir);
    const customersState = await localCustomersRepository(dir).read();
    const revision = Number(body.revision ?? 0);

    const result = await repo.mutate(revision, state => {
      switch (body.action) {
        case 'save-campaign': {
          const saved = saveCampaign(state, body.payload as unknown as Parameters<typeof saveCampaign>[1]);
          return { state: saved.state, meta: { campaign: saved.campaign } };
        }
        case 'campaign-status': {
          const next = setCampaignStatus(
            state,
            String(body.payload?.campaignId ?? ''),
            body.payload?.status as Parameters<typeof setCampaignStatus>[2],
          );
          return { state: next };
        }
        case 'save-flash-sale': {
          const saved = saveFlashSale(state, body.payload as unknown as Parameters<typeof saveFlashSale>[1]);
          return { state: saved.state, meta: { flashSale: saved.flashSale } };
        }
        case 'delete-flash-sale': {
          return { state: deleteFlashSale(state, String(body.payload?.flashSaleId ?? '')) };
        }
        case 'subscribe': {
          const sub = subscribeNewsletter(state, {
            email: String(body.payload?.email ?? ''),
            explicitConsent: !!body.payload?.explicitConsent,
            source: 'admin-manual',
            customers: customersState.customers,
            note: String(body.payload?.note ?? 'Added manually in Admin with documented consent.'),
          });
          return { state: sub.state, meta: { subscriber: sub.subscriber, alreadySubscribed: sub.alreadySubscribed } };
        }
        case 'unsubscribe': {
          const unsub = unsubscribeNewsletter(
            state,
            String(body.payload?.subscriberId ?? ''),
            String(body.payload?.reason ?? 'Unsubscribed via Admin'),
          );
          return { state: unsub.state, meta: { subscriber: unsub.subscriber } };
        }
        default:
          throw new MarketingError('Unsupported marketing action.', 400);
      }
    });

    return Response.json(result);
  } catch (error) {
    if (error instanceof MarketingError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Unable to save marketing changes.' }, { status: 500 });
  }
}
