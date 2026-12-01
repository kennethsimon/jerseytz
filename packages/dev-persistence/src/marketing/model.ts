import type { AdminOrder } from '../orders/model.ts';

export const campaignTypes = [
  ['new-season', 'New season launch'],
  ['new-release', 'New jersey release'],
  ['matchday', 'Matchday promotion'],
  ['flash-sale', 'Flash sale'],
  ['holiday', 'Holiday promotion'],
  ['collection-launch', 'Collection launch'],
  ['clearance', 'Clearance sale'],
  ['general', 'General promotion'],
] as const;
export type CampaignType = (typeof campaignTypes)[number][0];

export const campaignStatuses = [
  ['draft', 'Draft'],
  ['scheduled', 'Scheduled'],
  ['active', 'Active'],
  ['paused', 'Paused'],
  ['completed', 'Completed'],
  ['archived', 'Archived'],
] as const;
export type CampaignStatus = (typeof campaignStatuses)[number][0];

export const campaignChannels = [
  ['storefront', 'Storefront (live)'],
  ['email', 'Email (integration boundary)'],
  ['sms', 'SMS (integration boundary)'],
  ['whatsapp', 'WhatsApp (integration boundary)'],
  ['social', 'Social media (UTM link only)'],
] as const;
export type CampaignChannel = (typeof campaignChannels)[number][0];

export type Campaign = {
  id: string;
  name: string;
  description: string;
  objective: string;
  type: CampaignType;
  status: CampaignStatus;
  discountId: string;
  productIds: string[];
  collectionIds: string[];
  segmentId: string;
  startAt: string;
  endAt: string | null;
  bannerId: string;
  destinationUrl: string;
  channels: CampaignChannel[];
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  createdAt: string;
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

export type MarketingConsentEvent = {
  id: string;
  at: string;
  action: 'subscribed' | 'resubscribed' | 'unsubscribed';
  source: SubscriptionSource | 'customer-request' | 'admin-action';
  note: string;
};

export type NewsletterSubscriber = {
  id: string;
  email: string;
  customerId?: string;
  status: 'subscribed' | 'unsubscribed';
  source: SubscriptionSource;
  consentedAt: string;
  updatedAt: string;
  events: MarketingConsentEvent[];
};

export type MarketingState = {
  revision: number;
  sequence: number;
  campaigns: Campaign[];
  flashSales: FlashSale[];
  subscribers: NewsletterSubscriber[];
};

/** Provider-independent boundary for future external marketing delivery (Email, SMS, WhatsApp). */
export interface MarketingDeliveryAdapter {
  readonly channel: Exclude<CampaignChannel, 'storefront' | 'social'>;
  readonly configured: boolean;
  sendCampaignBatch(input: {
    campaignId: string;
    recipientIds: readonly string[];
    dryRun?: boolean;
  }): Promise<{ queued: number }>;
}

export function effectiveCampaignStatus(
  campaign: Campaign,
  nowIso = new Date().toISOString(),
): CampaignStatus {
  if (
    campaign.status === 'draft' ||
    campaign.status === 'paused' ||
    campaign.status === 'archived' ||
    campaign.status === 'completed'
  ) {
    return campaign.status;
  }
  const now = Date.parse(nowIso);
  const start = Date.parse(campaign.startAt);
  const end = campaign.endAt ? Date.parse(campaign.endAt) : null;
  if (!Number.isNaN(start) && now < start) return 'scheduled';
  if (end !== null && !Number.isNaN(end) && now >= end) return 'completed';
  return 'active';
}

export function effectiveFlashSaleStatus(
  sale: FlashSale,
  nowIso = new Date().toISOString(),
): EffectiveFlashSaleStatus {
  if (!sale.active) return 'disabled';
  const now = Date.parse(nowIso);
  const start = Date.parse(sale.startAt);
  const end = Date.parse(sale.endAt);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 'disabled';
  if (now < start) return 'scheduled';
  if (now >= end) return 'expired';
  return 'active';
}

export function activeFlashSaleIdSet(
  state: MarketingState,
  nowIso = new Date().toISOString(),
): Set<string> {
  return new Set(
    state.flashSales.filter(s => effectiveFlashSaleStatus(s, nowIso) === 'active').map(s => s.id),
  );
}

export function buildCampaignUtmUrl(campaign: Campaign, baseOrigin = ''): string {
  const dest = campaign.destinationUrl.trim() || '/shop';
  const params = new URLSearchParams();
  if (campaign.utmSource.trim()) params.set('utm_source', campaign.utmSource.trim());
  if (campaign.utmMedium.trim()) params.set('utm_medium', campaign.utmMedium.trim());
  if (campaign.utmCampaign.trim()) params.set('utm_campaign', campaign.utmCampaign.trim());
  if (campaign.utmContent.trim()) params.set('utm_content', campaign.utmContent.trim());
  const qs = params.toString();
  const base = baseOrigin
    ? `${baseOrigin.replace(/\/$/, '')}${dest.startsWith('/') ? dest : `/${dest}`}`
    : dest;
  if (!qs) return base;
  return `${base}${base.includes('?') ? '&' : '?'}${qs}`;
}

export function countCampaignAttributedOrders(
  campaign: Campaign,
  orders: readonly AdminOrder[],
): number {
  if (!campaign.discountId) return 0;
  return orders.filter(
    o =>
      o.status !== 'cancelled' &&
      o.paymentStatus === 'paid' &&
      o.appliedDiscounts?.some(d => d.discountId === campaign.discountId),
  ).length;
}

export function initialMarketingState(): MarketingState {
  const now = '2026-11-30T00:00:00.000Z';
  return {
    revision: 0,
    sequence: 1005,
    campaigns: [
      {
        id: 'camp-season-kickoff',
        name: 'National & Club Matchday Kickoff',
        description:
          'Storefront matchday promotion highlighting national team and club jerseys with code MATCHDAY10.',
        objective: 'Drive multi-jersey matchday orders across Tanzania',
        type: 'matchday',
        status: 'active',
        discountId: 'disc-matchday10',
        productIds: ['argentina', 'spain', 'germany', 'portugal'],
        collectionIds: ['national', 'clubs'],
        segmentId: '',
        startAt: '2026-01-01T00:00:00.000Z',
        endAt: null,
        bannerId: 'banner-promo-main',
        destinationUrl: '/shop/national-teams',
        channels: ['storefront', 'social'],
        utmSource: 'jerseytz',
        utmMedium: 'storefront-banner',
        utmCampaign: 'matchday-kickoff',
        utmContent: 'promo-banner',
        createdAt: now,
        updatedAt: now,
      },
    ],
    flashSales: [],
    subscribers: [],
  };
}

export function summarizeMarketing(
  state: MarketingState,
  orders: readonly AdminOrder[] = [],
  nowIso = new Date().toISOString(),
  periodDays = 30,
) {
  const cutoff = Date.parse(nowIso) - periodDays * 86_400_000;
  const nonArchived = state.campaigns.filter(c => c.status !== 'archived');
  const activeCampaigns = nonArchived.filter(
    c => effectiveCampaignStatus(c, nowIso) === 'active',
  ).length;
  const scheduledCampaigns = nonArchived.filter(
    c => effectiveCampaignStatus(c, nowIso) === 'scheduled',
  ).length;
  const activeFlashSales = state.flashSales.filter(
    f => effectiveFlashSaleStatus(f, nowIso) === 'active',
  ).length;
  const activeSubscribers = state.subscribers.filter(s => s.status === 'subscribed').length;
  const unsubscribedCount = state.subscribers.filter(s => s.status === 'unsubscribed').length;
  const newSubscribersInPeriod = state.subscribers.filter(
    s => s.status === 'subscribed' && Date.parse(s.consentedAt) >= cutoff,
  ).length;
  const attributedOrders = nonArchived.reduce(
    (sum, c) => sum + countCampaignAttributedOrders(c, orders),
    0,
  );

  return {
    activeCampaigns,
    scheduledCampaigns,
    activeFlashSales,
    totalSubscribers: state.subscribers.length,
    activeSubscribers,
    unsubscribedCount,
    newSubscribersInPeriod,
    attributedOrders,
  };
}
