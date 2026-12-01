import {
  PayloadValidationError,
  readBoolean,
  readOptionalNullableString,
  readOptionalString,
  readRequiredString,
  readSafeInteger,
  readStringArray,
} from '@jerseytz/contracts';
import { authorizeStaffApi, parseAdminMutationEnvelope } from '../../../lib/api-guard';
import { catalogueDirectory } from '../../../lib/catalogue/repository';
import { localCustomersRepository } from '../../../lib/customers/repository';
import {
  campaignChannels,
  campaignStatuses,
  campaignTypes,
  type CampaignChannel,
  type CampaignStatus,
  type CampaignType,
} from '../../../lib/marketing/model';
import {
  deleteFlashSale,
  exportSubscribersCsv,
  MarketingError,
  saveCampaign,
  saveFlashSale,
  setCampaignStatus,
  subscribeNewsletter,
  unsubscribeNewsletter,
  type SaveCampaignInput,
  type SaveFlashSaleInput,
} from '../../../lib/marketing/operations';
import { localMarketingRepository } from '../../../lib/marketing/repository';

function parseCampaignStatus(raw: unknown): CampaignStatus {
  if (typeof raw === 'string' && campaignStatuses.some(([id]) => id === raw)) {
    return raw as CampaignStatus;
  }
  throw new PayloadValidationError('Invalid campaign status.', 'status');
}

function parseSaveCampaignPayload(payload: Record<string, unknown>): SaveCampaignInput {
  const typeRaw = readRequiredString(payload, 'type', 40);
  if (!campaignTypes.some(([id]) => id === typeRaw)) {
    throw new PayloadValidationError('Invalid campaign type.', 'type');
  }
  const rawChannels = readStringArray(payload, 'channels', 10);
  const channels = rawChannels.filter((ch): ch is CampaignChannel =>
    campaignChannels.some(([id]) => id === ch),
  );

  return {
    ...(typeof payload.id === 'string' && payload.id.trim() ? { id: payload.id.trim() } : {}),
    name: readRequiredString(payload, 'name', 140),
    description: readOptionalString(payload, 'description', '', 1000),
    objective: readOptionalString(payload, 'objective', '', 300),
    type: typeRaw as CampaignType,
    status: parseCampaignStatus(payload.status ?? 'draft'),
    discountId: readOptionalString(payload, 'discountId', '', 80),
    productIds: readStringArray(payload, 'productIds', 200),
    collectionIds: readStringArray(payload, 'collectionIds', 100),
    segmentId: readOptionalString(payload, 'segmentId', '', 80),
    startAt: readRequiredString(payload, 'startAt', 64),
    endAt: readOptionalNullableString(payload, 'endAt', 64),
    bannerId: readOptionalString(payload, 'bannerId', '', 80),
    destinationUrl: readOptionalString(payload, 'destinationUrl', '/shop', 500),
    channels,
    utmSource: readOptionalString(payload, 'utmSource', '', 120),
    utmMedium: readOptionalString(payload, 'utmMedium', '', 120),
    utmCampaign: readOptionalString(payload, 'utmCampaign', '', 120),
    utmContent: readOptionalString(payload, 'utmContent', '', 120),
  };
}

function parseSaveFlashSalePayload(payload: Record<string, unknown>): SaveFlashSaleInput {
  const maxQtyRaw = payload.maxEligibleQuantity;
  const maxEligibleQuantity =
    maxQtyRaw === undefined || maxQtyRaw === null
      ? null
      : readSafeInteger(payload, 'maxEligibleQuantity', { min: 1, max: 1000 });

  return {
    ...(typeof payload.id === 'string' && payload.id.trim() ? { id: payload.id.trim() } : {}),
    name: readRequiredString(payload, 'name', 140),
    title: readOptionalString(payload, 'title', '', 140),
    description: readOptionalString(payload, 'description', '', 1000),
    productIds: readStringArray(payload, 'productIds', 200),
    collectionIds: readStringArray(payload, 'collectionIds', 100),
    discountId: readOptionalString(payload, 'discountId', '', 80),
    startAt: readRequiredString(payload, 'startAt', 64),
    endAt: readRequiredString(payload, 'endAt', 64),
    bannerId: readOptionalString(payload, 'bannerId', '', 80),
    showCountdown: readBoolean(payload, 'showCountdown', true),
    destinationUrl: readOptionalString(payload, 'destinationUrl', '/shop', 500),
    maxEligibleQuantity,
    active: readBoolean(payload, 'active', true),
  };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const dir = catalogueDirectory(process.cwd());
  if (url.searchParams.get('format') === 'subscribers-csv') {
    const guard = await authorizeStaffApi(['subscribers.export']);
    if (!guard.ok) return guard.response;
    const state = await localMarketingRepository(dir).read();
    return new Response(exportSubscribersCsv(state), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="jerseytz-subscribers.csv"',
      },
    });
  }
  const guard = await authorizeStaffApi(['campaigns.manage', 'discounts.read', 'subscribers.read']);
  if (!guard.ok) return guard.response;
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
    const { action, revision, payload } = parseAdminMutationEnvelope(raw);

    const subscriberAction = action === 'subscribe' || action === 'unsubscribe';
    const guard = await authorizeStaffApi(
      subscriberAction
        ? ['customers.manage_consent', 'campaigns.manage']
        : ['campaigns.manage'],
    );
    if (!guard.ok) return guard.response;

    const dir = catalogueDirectory(process.cwd());
    const repo = localMarketingRepository(dir);
    const customersState = await localCustomersRepository(dir).read();

    const result = await repo.mutate(revision, state => {
      switch (action) {
        case 'save-campaign': {
          const saved = saveCampaign(state, parseSaveCampaignPayload(payload));
          return { state: saved.state, meta: { campaign: saved.campaign } };
        }
        case 'campaign-status': {
          const next = setCampaignStatus(
            state,
            readRequiredString(payload, 'campaignId', 80),
            parseCampaignStatus(payload.status),
          );
          return { state: next };
        }
        case 'save-flash-sale': {
          const saved = saveFlashSale(state, parseSaveFlashSalePayload(payload));
          return { state: saved.state, meta: { flashSale: saved.flashSale } };
        }
        case 'delete-flash-sale': {
          return { state: deleteFlashSale(state, readRequiredString(payload, 'flashSaleId', 80)) };
        }
        case 'subscribe': {
          const sub = subscribeNewsletter(state, {
            email: readRequiredString(payload, 'email', 254),
            explicitConsent: readBoolean(payload, 'explicitConsent', false),
            source: 'admin-manual',
            customers: customersState.customers,
            note: readOptionalString(
              payload,
              'note',
              'Added manually in Admin with documented consent.',
              300,
            ),
          });
          return {
            state: sub.state,
            meta: { subscriber: sub.subscriber, alreadySubscribed: sub.alreadySubscribed },
          };
        }
        case 'unsubscribe': {
          const unsub = unsubscribeNewsletter(
            state,
            readRequiredString(payload, 'subscriberId', 80),
            readOptionalString(payload, 'reason', 'Unsubscribed via Admin', 300),
          );
          return { state: unsub.state, meta: { subscriber: unsub.subscriber } };
        }
        default:
          throw new MarketingError('Unsupported marketing action.', 400);
      }
    });

    return Response.json(result);
  } catch (error) {
    if (error instanceof PayloadValidationError) {
      return Response.json({ error: error.message, field: error.field }, { status: error.status });
    }
    if (error instanceof MarketingError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Unable to save marketing changes.' }, { status: 500 });
  }
}
