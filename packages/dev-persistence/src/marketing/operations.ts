import { randomUUID } from 'node:crypto';
import type { CustomerRecord } from '../customers/model.ts';
import {
  campaignChannels,
  campaignStatuses,
  campaignTypes,
  type Campaign,
  type CampaignChannel,
  type CampaignStatus,
  type CampaignType,
  type FlashSale,
  type MarketingState,
  type NewsletterSubscriber,
  type SubscriptionSource,
} from './model.ts';

export class MarketingError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function validateSafeInternalOrHttpPath(url: string, label: string) {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || /[\s<>]/.test(trimmed)) {
      throw new MarketingError(`Enter a valid relative storefront path for ${label}.`);
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new MarketingError(`${label} must use https://, http://, or a relative /path.`);
    }
    return trimmed;
  } catch {
    throw new MarketingError(`Enter a valid destination path (e.g. /shop) for ${label}.`);
  }
}

export type SaveCampaignInput = {
  id?: string;
  name: string;
  description?: string;
  objective?: string;
  type: CampaignType;
  status: CampaignStatus;
  discountId?: string;
  productIds?: string[];
  collectionIds?: string[];
  segmentId?: string;
  startAt: string;
  endAt?: string | null;
  bannerId?: string;
  destinationUrl?: string;
  channels?: CampaignChannel[];
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
};

export function saveCampaign(
  current: MarketingState,
  input: SaveCampaignInput,
): { state: MarketingState; campaign: Campaign } {
  const name = input.name?.trim() ?? '';
  if (!name) throw new MarketingError('Enter a campaign name.');
  if (!campaignTypes.some(([id]) => id === input.type))
    throw new MarketingError('Select a valid campaign type.');
  if (!campaignStatuses.some(([id]) => id === input.status))
    throw new MarketingError('Select a valid campaign status.');

  const startMs = Date.parse(input.startAt);
  if (!input.startAt || Number.isNaN(startMs))
    throw new MarketingError('Enter a valid campaign start date.');
  const endAt = input.endAt?.trim() ? input.endAt.trim() : null;
  if (endAt !== null) {
    const endMs = Date.parse(endAt);
    if (Number.isNaN(endMs) || endMs <= startMs) {
      throw new MarketingError('Campaign end date must be after the start date.');
    }
  }

  const destinationUrl =
    validateSafeInternalOrHttpPath(input.destinationUrl ?? '/shop', 'Landing page destination') ||
    '/shop';
  const channels = (input.channels ?? ['storefront']).filter((ch): ch is CampaignChannel =>
    campaignChannels.some(([id]) => id === ch),
  );

  const state = structuredClone(current);
  const now = new Date().toISOString();
  const idx = input.id ? state.campaigns.findIndex(c => c.id === input.id) : -1;
  const prev = idx >= 0 ? state.campaigns[idx] : undefined;

  const campaign: Campaign = {
    id: prev?.id ?? (input.id?.trim() || `camp-${randomUUID().slice(0, 8)}`),
    name,
    description: (input.description ?? '').trim().slice(0, 800),
    objective: (input.objective ?? '').trim().slice(0, 300),
    type: input.type,
    status: input.status,
    discountId: (input.discountId ?? '').trim(),
    productIds: [...new Set(input.productIds ?? [])],
    collectionIds: [...new Set(input.collectionIds ?? [])],
    segmentId: (input.segmentId ?? '').trim(),
    startAt: new Date(startMs).toISOString(),
    endAt: endAt ? new Date(endAt).toISOString() : null,
    bannerId: (input.bannerId ?? '').trim(),
    destinationUrl,
    channels: channels.length ? channels : ['storefront'],
    utmSource: (input.utmSource ?? '').trim().slice(0, 80),
    utmMedium: (input.utmMedium ?? '').trim().slice(0, 80),
    utmCampaign: (input.utmCampaign ?? '').trim().slice(0, 120),
    utmContent: (input.utmContent ?? '').trim().slice(0, 120),
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };

  if (idx >= 0) state.campaigns[idx] = campaign;
  else state.campaigns.unshift(campaign);
  return { state, campaign };
}

export function setCampaignStatus(
  current: MarketingState,
  campaignId: string,
  status: CampaignStatus,
): MarketingState {
  const state = structuredClone(current);
  const campaign = state.campaigns.find(c => c.id === campaignId);
  if (!campaign) throw new MarketingError('Campaign not found.', 404);
  campaign.status = status;
  campaign.updatedAt = new Date().toISOString();
  return state;
}

export type SaveFlashSaleInput = {
  id?: string;
  name: string;
  title?: string;
  description?: string;
  productIds?: string[];
  collectionIds?: string[];
  discountId?: string;
  startAt: string;
  endAt: string;
  bannerId?: string;
  showCountdown?: boolean;
  destinationUrl?: string;
  maxEligibleQuantity?: number | null;
  active?: boolean;
};

export function saveFlashSale(
  current: MarketingState,
  input: SaveFlashSaleInput,
): { state: MarketingState; flashSale: FlashSale } {
  const name = input.name?.trim() ?? '';
  if (!name) throw new MarketingError('Enter an internal flash sale name.');
  const startMs = Date.parse(input.startAt);
  const endMs = Date.parse(input.endAt);
  if (!input.startAt || Number.isNaN(startMs))
    throw new MarketingError('Enter a valid flash sale start date and time.');
  if (!input.endAt || Number.isNaN(endMs) || endMs <= startMs) {
    throw new MarketingError('Flash sale end date and time must be strictly after the start time.');
  }
  const productIds = [...new Set(input.productIds ?? [])];
  const collectionIds = [...new Set(input.collectionIds ?? [])];
  if (!productIds.length && !collectionIds.length) {
    throw new MarketingError(
      'Select at least one eligible product or collection for the flash sale.',
    );
  }

  const maxQty = input.maxEligibleQuantity ?? null;
  if (maxQty !== null && (!Number.isSafeInteger(maxQty) || maxQty < 1)) {
    throw new MarketingError('Maximum eligible quantity must be at least 1 or left blank.');
  }

  const destinationUrl =
    validateSafeInternalOrHttpPath(input.destinationUrl ?? '/shop', 'Storefront destination') ||
    '/shop';
  const state = structuredClone(current);
  const now = new Date().toISOString();
  const idx = input.id ? state.flashSales.findIndex(f => f.id === input.id) : -1;
  const prev = idx >= 0 ? state.flashSales[idx] : undefined;

  const flashSale: FlashSale = {
    id: prev?.id ?? (input.id?.trim() || `flash-${randomUUID().slice(0, 8)}`),
    name,
    title: input.title?.trim() || name,
    description: (input.description ?? '').trim().slice(0, 500),
    productIds,
    collectionIds,
    discountId: (input.discountId ?? '').trim(),
    startAt: new Date(startMs).toISOString(),
    endAt: new Date(endMs).toISOString(),
    bannerId: (input.bannerId ?? '').trim(),
    showCountdown: input.showCountdown ?? true,
    destinationUrl,
    maxEligibleQuantity: maxQty,
    active: input.active ?? true,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };

  if (idx >= 0) state.flashSales[idx] = flashSale;
  else state.flashSales.unshift(flashSale);
  return { state, flashSale };
}

export function deleteFlashSale(current: MarketingState, flashSaleId: string): MarketingState {
  const state = structuredClone(current);
  state.flashSales = state.flashSales.filter(f => f.id !== flashSaleId);
  return state;
}

export function subscribeNewsletter(
  current: MarketingState,
  input: {
    email: string;
    explicitConsent: boolean;
    source: SubscriptionSource;
    customers?: readonly CustomerRecord[];
    note?: string;
  },
): { state: MarketingState; subscriber: NewsletterSubscriber; alreadySubscribed: boolean } {
  if (!input.explicitConsent) {
    throw new MarketingError('Explicit marketing consent is required to subscribe.');
  }
  const email = input.email.trim().toLowerCase();
  if (!email || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new MarketingError('Enter a valid email address.');
  }

  const state = structuredClone(current);
  const now = new Date().toISOString();
  const matchedCustomer = input.customers?.find(c => c.email.trim().toLowerCase() === email);
  const existing = state.subscribers.find(s => s.email === email);

  if (existing) {
    if (existing.status === 'subscribed') {
      if (matchedCustomer && !existing.customerId) existing.customerId = matchedCustomer.id;
      return { state, subscriber: existing, alreadySubscribed: true };
    }
    existing.status = 'subscribed';
    existing.source = input.source;
    existing.consentedAt = now;
    existing.updatedAt = now;
    if (matchedCustomer) existing.customerId = matchedCustomer.id;
    existing.events.unshift({
      id: randomUUID(),
      at: now,
      action: 'resubscribed',
      source: input.source,
      note: input.note?.trim() || 'Re-confirmed explicit marketing consent.',
    });
    return { state, subscriber: existing, alreadySubscribed: false };
  }

  const subscriber: NewsletterSubscriber = {
    id: `sub-${randomUUID().slice(0, 8)}`,
    email,
    ...(matchedCustomer ? { customerId: matchedCustomer.id } : {}),
    status: 'subscribed',
    source: input.source,
    consentedAt: now,
    updatedAt: now,
    events: [
      {
        id: randomUUID(),
        at: now,
        action: 'subscribed',
        source: input.source,
        note: input.note?.trim() || 'Explicit marketing consent recorded.',
      },
    ],
  };
  state.subscribers.unshift(subscriber);
  return { state, subscriber, alreadySubscribed: false };
}

export function unsubscribeNewsletter(
  current: MarketingState,
  subscriberIdOrEmail: string,
  reason = 'Unsubscribed by administrator',
): { state: MarketingState; subscriber: NewsletterSubscriber } {
  const state = structuredClone(current);
  const needle = subscriberIdOrEmail.trim().toLowerCase();
  const sub = state.subscribers.find(s => s.id === subscriberIdOrEmail || s.email === needle);
  if (!sub) throw new MarketingError('Subscriber record not found.', 404);
  if (sub.status === 'unsubscribed') return { state, subscriber: sub };

  const now = new Date().toISOString();
  sub.status = 'unsubscribed';
  sub.updatedAt = now;
  sub.events.unshift({
    id: randomUUID(),
    at: now,
    action: 'unsubscribed',
    source: 'admin-action',
    note: reason.trim().slice(0, 300),
  });
  return { state, subscriber: sub };
}

export function exportSubscribersCsv(state: MarketingState): string {
  const esc = (v: string | undefined) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    'id',
    'email',
    'customer_id',
    'status',
    'source',
    'consented_at',
    'updated_at',
  ].join(',');
  const rows = state.subscribers.map(s =>
    [s.id, s.email, s.customerId ?? '', s.status, s.source, s.consentedAt, s.updatedAt]
      .map(esc)
      .join(','),
  );
  return [header, ...rows].join('\n');
}
