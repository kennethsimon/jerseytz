'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowDownToLine, Copy, Flame, History, Plus, Search, Trash2, UserX } from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import { formatPrice } from '../../lib/commerce';
import type { CustomersState } from '../../lib/customers/model';
import { eatDateTimeToIso, isoToEatParts, STORE_TIMEZONE, summarizeDiscounts, type DiscountsState } from '../../lib/discounts/model';
import {
  buildCampaignUtmUrl,
  campaignChannels,
  campaignStatuses,
  campaignTypes,
  countCampaignAttributedOrders,
  effectiveCampaignStatus,
  effectiveFlashSaleStatus,
  summarizeMarketing,
  type Campaign,
  type CampaignChannel,
  type CampaignStatus,
  type CampaignType,
  type FlashSale,
  type MarketingState,
  type NewsletterSubscriber,
} from '../../lib/marketing/model';
import type { OrdersState } from '../../lib/orders/model';
import type { StorefrontCmsState } from '../../lib/storefront/model';
import { Amount, Check, Field, PageHeading, Section } from '../catalogue/Controls';
import { Drawer } from '../inventory/InventoryShell';

const campTypeMap = new Map<string, string>(campaignTypes);
const formatEat = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: STORE_TIMEZONE });

export function MarketingSubnav() {
  const path = usePathname();
  const items = [
    { href: '/admin/marketing', label: 'Overview', exact: true },
    { href: '/admin/marketing/campaigns', label: 'Campaigns' },
    { href: '/admin/marketing/flash-sales', label: 'Flash sales' },
    { href: '/admin/marketing/subscribers', label: 'Subscribers' },
    { href: '/admin/discounts', label: 'Discounts' },
  ];
  return <nav className="inv-subnav" aria-label="Marketing sections">
    {items.map(item => {
      const active = item.exact ? path === item.href : path === item.href || path.startsWith(item.href + '/');
      return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}>{item.label}</Link>;
    })}
  </nav>;
}

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  const tone = status === 'active' ? 'success'
    : status === 'scheduled' ? 'warning'
      : status === 'paused' ? 'danger'
        : 'neutral';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{status.charAt(0).toUpperCase() + status.slice(1)}</span>;
}

export function useMarketingMutation(initial: MarketingState) {
  const [marketing, setMarketing] = useState(initial);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const router = useRouter();

  async function mutate(action: string, payload: unknown, successText: string) {
    if (pending) return { ok: false as const };
    setPending(true);
    setNotice(undefined);
    try {
      const res = await fetch('/admin-api/marketing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: marketing.revision, action, payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ text: data.error || 'Unable to save marketing update.', error: true });
        return { ok: false as const };
      }
      if (data.marketing) setMarketing(data.marketing);
      setNotice({ text: successText });
      router.refresh();
      return { ok: true as const, marketing: data.marketing as MarketingState, meta: data.meta as Record<string, unknown> | undefined };
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : 'Network error.', error: true });
      return { ok: false as const };
    } finally {
      setPending(false);
    }
  }

  const feedback = notice && (
    <div className={`catalog-feedback ${notice.error ? 'catalog-alert' : ''}`} role={notice.error ? 'alert' : 'status'}>
      {notice.text}
    </div>
  );
  return { marketing, pending, feedback, mutate, setNotice };
}

export function MarketingOverviewWorkspace({
  initialMarketing,
  discounts,
  orders,
  customers,
}: {
  initialMarketing: MarketingState;
  discounts: DiscountsState;
  orders: OrdersState;
  customers: CustomersState;
}) {
  const { marketing, pending, feedback, mutate } = useMarketingMutation(initialMarketing);
  const nowIso = new Date().toISOString();
  const summary = summarizeMarketing(marketing, orders.orders, nowIso);
  const discSummary = summarizeDiscounts(discounts, nowIso);

  return <div className="catalog-listing">
    <PageHeading
      title="Marketing"
      description="Organize seasonal jersey launches, matchday promotions, flash sales and newsletter consent."
      actions={<>
        <Link className="catalog-button" href="/admin/marketing/flash-sales"><Flame size={15} />Flash sales</Link>
        <Link className="catalog-button catalog-primary" href="/admin/marketing/campaigns/new"><Plus size={15} />Create campaign</Link>
      </>}
    />
    <MarketingSubnav />
    {feedback}

    <dl className="inv-summary" aria-label="Marketing summary">
      <div className="inv-stat"><dt>Active campaigns</dt><dd>{summary.activeCampaigns}</dd><small>{summary.scheduledCampaigns} scheduled</small></div>
      <div className="inv-stat"><dt>Active discounts</dt><dd>{discSummary.activeCount}</dd><small><Link href="/admin/discounts">Manage promotions</Link></small></div>
      <div className="inv-stat"><dt>Newsletter subscribers</dt><dd>{summary.activeSubscribers}</dd><small>{summary.newSubscribersInPeriod} joined in last 30d</small></div>
      <div className="inv-stat"><dt>Attributed orders</dt><dd>{summary.attributedOrders}</dd><small>Paid orders using campaign codes</small></div>
    </dl>

    <CampaignsTable
      campaigns={marketing.campaigns}
      discounts={discounts}
      customers={customers}
      orders={orders}
      pending={pending}
      onStatusChange={(id, status) => mutate('campaign-status', { campaignId: id, status }, `Campaign marked ${status}.`)}
    />
  </div>;
}

function CampaignsTable({
  campaigns,
  discounts,
  customers,
  orders,
  pending,
  onStatusChange,
}: {
  campaigns: Campaign[];
  discounts: DiscountsState;
  customers: CustomersState;
  orders: OrdersState;
  pending: boolean;
  onStatusChange: (id: string, status: CampaignStatus) => void;
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const nowIso = new Date().toISOString();

  const rows = campaigns.filter(c => {
    const eff = effectiveCampaignStatus(c, nowIso);
    if (!statusFilter && eff === 'archived') return false;
    if (statusFilter && eff !== statusFilter) return false;
    if (query.trim() && !`${c.name} ${c.objective} ${c.utmCampaign}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
    return true;
  });

  return <section className="admin-panel catalog-table-panel">
    <div className="catalog-toolbar">
      <label className="catalog-search">
        <Search size={16} />
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search campaign name, objective or UTM tag" />
      </label>
      <div className="catalog-actions">
        <Field label="Status"><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All non-archived</option>
          {campaignStatuses.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></Field>
      </div>
    </div>

    {rows.length ? <div className="admin-table-scroll">
      <table className="admin-table catalog-table">
        <thead><tr>
          <th>Campaign name</th>
          <th>Type</th>
          <th>Associated promotion</th>
          <th>Audience</th>
          <th>Status</th>
          <th className="inv-num">Orders</th>
          <th>Start</th>
          <th>End</th>
          <th>Actions</th>
        </tr></thead>
        <tbody>
          {rows.map(c => {
            const eff = effectiveCampaignStatus(c, nowIso);
            const disc = discounts.discounts.find(d => d.id === c.discountId);
            const seg = customers.segments.find(s => s.id === c.segmentId);
            const attrCount = countCampaignAttributedOrders(c, orders.orders);
            return <tr key={c.id}>
              <th scope="row">
                <Link className="catalog-link" href={`/admin/marketing/campaigns/${c.id}`}><strong>{c.name}</strong></Link>
                {c.objective && <div><small>{c.objective}</small></div>}
              </th>
              <td>{campTypeMap.get(c.type) ?? c.type}</td>
              <td>{disc ? <Link href={`/admin/discounts/${disc.id}`}>{disc.code || disc.name}</Link> : '—'}</td>
              <td>{seg ? seg.name : 'All shoppers'}</td>
              <td><CampaignStatusBadge status={eff} /></td>
              <td className="inv-num">{attrCount}</td>
              <td>{formatEat.format(new Date(c.startAt))}</td>
              <td>{c.endAt ? formatEat.format(new Date(c.endAt)) : 'Ongoing'}</td>
              <td>
                <div className="catalog-actions">
                  <Link className="catalog-button" href={`/admin/marketing/campaigns/${c.id}`}>Edit</Link>
                  {c.status === 'active' ? (
                    <button type="button" className="catalog-button" disabled={pending} onClick={() => onStatusChange(c.id, 'paused')}>Pause</button>
                  ) : c.status !== 'archived' ? (
                    <button type="button" className="catalog-button" disabled={pending} onClick={() => onStatusChange(c.id, 'active')}>Activate</button>
                  ) : null}
                </div>
              </td>
            </tr>;
          })}
        </tbody>
      </table>
    </div> : <div className="admin-empty catalog-empty">
      <strong>No campaigns found</strong>
      <p>Create a campaign to coordinate banners, UTM tracking links and promotional discounts.</p>
    </div>}
  </section>;
}

export function CampaignsListingWorkspace({
  initialMarketing,
  discounts,
  orders,
  customers,
}: {
  initialMarketing: MarketingState;
  discounts: DiscountsState;
  orders: OrdersState;
  customers: CustomersState;
}) {
  const { marketing, pending, feedback, mutate } = useMarketingMutation(initialMarketing);
  return <div className="catalog-listing">
    <PageHeading
      title="Campaigns"
      description="Coordinate storefront launches, seasonal promotions and UTM tracking destinations."
      actions={<Link className="catalog-button catalog-primary" href="/admin/marketing/campaigns/new"><Plus size={15} />Create campaign</Link>}
    />
    <MarketingSubnav />
    {feedback}
    <CampaignsTable
      campaigns={marketing.campaigns}
      discounts={discounts}
      customers={customers}
      orders={orders}
      pending={pending}
      onStatusChange={(id, status) => mutate('campaign-status', { campaignId: id, status }, `Campaign marked ${status}.`)}
    />
  </div>;
}

export function CampaignEditorWorkspace({
  initialMarketing,
  catalogue,
  discounts,
  customers,
  storefront,
  campaignId,
}: {
  initialMarketing: MarketingState;
  catalogue: Catalogue;
  discounts: DiscountsState;
  customers: CustomersState;
  storefront: StorefrontCmsState;
  campaignId?: string;
}) {
  const { marketing, pending, feedback, mutate, setNotice } = useMarketingMutation(initialMarketing);
  const existing = campaignId ? marketing.campaigns.find(c => c.id === campaignId) : undefined;
  const router = useRouter();

  const sParts = isoToEatParts(existing?.startAt ?? new Date().toISOString());
  const eParts = isoToEatParts(existing?.endAt ?? null);

  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [objective, setObjective] = useState(existing?.objective ?? '');
  const [type, setType] = useState<CampaignType>(existing?.type ?? 'matchday');
  const [status, setStatus] = useState<CampaignStatus>(existing?.status ?? 'draft');
  const [discountId, setDiscountId] = useState(existing?.discountId ?? '');
  const [productIds, setProductIds] = useState<string[]>(existing?.productIds ?? []);
  const [collectionIds, setCollectionIds] = useState<string[]>(existing?.collectionIds ?? []);
  const [segmentId, setSegmentId] = useState(existing?.segmentId ?? '');
  const [bannerId, setBannerId] = useState(existing?.bannerId ?? '');
  const [destinationUrl, setDestinationUrl] = useState(existing?.destinationUrl ?? '/shop');
  const [channels, setChannels] = useState<CampaignChannel[]>(existing?.channels ?? ['storefront']);
  const [startDate, setStartDate] = useState(sParts.date || new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState(sParts.time || '00:00');
  const [endDate, setEndDate] = useState(eParts.date);
  const [endTime, setEndTime] = useState(eParts.time || '23:59');
  const [utmSource, setUtmSource] = useState(existing?.utmSource ?? 'jerseytz');
  const [utmMedium, setUtmMedium] = useState(existing?.utmMedium ?? 'storefront');
  const [utmCampaign, setUtmCampaign] = useState(existing?.utmCampaign ?? '');
  const [utmContent, setUtmContent] = useState(existing?.utmContent ?? '');
  const [copied, setCopied] = useState(false);

  const previewUrl = buildCampaignUtmUrl({
    id: 'preview', name, description, objective, type, status, discountId, productIds, collectionIds,
    segmentId, startAt: new Date().toISOString(), endAt: null, bannerId, destinationUrl, channels,
    utmSource, utmMedium, utmCampaign, utmContent, createdAt: '', updatedAt: '',
  }, storefront.seo.canonicalOrigin);

  async function save() {
    const startAt = eatDateTimeToIso(startDate, startTime);
    const endAt = endDate ? eatDateTimeToIso(endDate, endTime) : null;
    if (!startAt) {
      setNotice({ text: 'Enter a valid start date.', error: true });
      return;
    }
    const res = await mutate('save-campaign', {
      id: existing?.id, name, description, objective, type, status, discountId,
      productIds, collectionIds, segmentId, startAt, endAt, bannerId, destinationUrl,
      channels, utmSource, utmMedium, utmCampaign, utmContent,
    }, existing ? 'Campaign updated.' : 'Campaign created.');
    if (res.ok && !existing && res.meta?.campaign) {
      const c = res.meta.campaign as Campaign;
      router.push(`/admin/marketing/campaigns/${c.id}`);
    }
  }

  const toggle = <T extends string>(arr: T[], item: T): T[] => arr.includes(item) ? arr.filter(x => x !== item) : [...arr, item];

  return <div className="catalog-listing">
    <PageHeading
      title={existing ? existing.name : 'Create campaign'}
      description="Link promotions, featured catalogue items, storefront banners and UTM tracking parameters."
      back={{ href: '/admin/marketing/campaigns', label: 'Campaigns' }}
      actions={<button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={save}>{pending ? 'Saving…' : 'Save campaign'}</button>}
    />
    {feedback}

    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 16 }}>
        <Section title="Campaign details">
          <div className="catalog-fields">
            <Field label="Campaign name"><input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. AFCON & National Kits Launch" /></Field>
            <Field label="Campaign type">
              <select value={type} onChange={e => setType(e.target.value as CampaignType)}>
                {campaignTypes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </Field>
            <Field label="Campaign objective"><input value={objective} onChange={e => setObjective(e.target.value)} placeholder="e.g. Highlight 2026 national kits" /></Field>
            <Field label="Status">
              <select value={status} onChange={e => setStatus(e.target.value as CampaignStatus)}>
                {campaignStatuses.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Internal description"><textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} /></Field>
        </Section>

        <Section title="Promotion, banner & audience associations">
          <div className="catalog-fields">
            <Field label="Associated discount">
              <select value={discountId} onChange={e => setDiscountId(e.target.value)}>
                <option value="">None</option>
                {discounts.discounts.filter(d => d.status !== 'archived').map(d => (
                  <option key={d.id} value={d.id}>{d.name} {d.code ? `(${d.code})` : '(Auto)'}</option>
                ))}
              </select>
            </Field>
            <Field label="Associated storefront banner">
              <select value={bannerId} onChange={e => setBannerId(e.target.value)}>
                <option value="">None</option>
                {storefront.banners.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </Field>
            <Field label="Target customer segment">
              <select value={segmentId} onChange={e => setSegmentId(e.target.value)}>
                <option value="">All customers</option>
                {customers.segments.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Landing page destination"><input value={destinationUrl} onChange={e => setDestinationUrl(e.target.value)} placeholder="/shop/national-teams" /></Field>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
            <div>
              <strong style={{ fontSize: 12 }}>Featured collections</strong>
              <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
                {catalogue.collections.map(c => <Check key={c.id} label={c.name} checked={collectionIds.includes(c.id)} onChange={() => setCollectionIds(toggle(collectionIds, c.id))} />)}
              </div>
            </div>
            <div>
              <strong style={{ fontSize: 12 }}>Featured products</strong>
              <div style={{ maxHeight: 150, overflowY: 'auto', display: 'grid', gap: 4, marginTop: 6 }}>
                {catalogue.products.map(p => <Check key={p.id} label={p.name} checked={productIds.includes(p.id)} onChange={() => setProductIds(toggle(productIds, p.id))} />)}
              </div>
            </div>
          </div>
        </Section>

        <Section title={`Schedule (${STORE_TIMEZONE}) & channels`} description="Only Storefront publishing operates directly in this phase. External Email, SMS and WhatsApp channels are prepared boundaries and do not send live messages.">
          <div className="catalog-fields">
            <Field label="Start date"><input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} /></Field>
            <Field label="Start time"><input type="time" value={startTime} onChange={e => setStartTime(e.target.value)} /></Field>
            <Field label="End date (optional)"><input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} /></Field>
            <Field label="End time"><input type="time" value={endTime} onChange={e => setEndTime(e.target.value)} /></Field>
          </div>
          <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
            {campaignChannels.map(([id, label]) => (
              <Check key={id} label={label} checked={channels.includes(id)} onChange={() => setChannels(toggle(channels, id))} />
            ))}
          </div>
        </Section>
      </div>

      <div style={{ display: 'grid', gap: 16 }}>
        <Section title="Campaign UTM URL builder" description="Shareable destination link with standard UTM parameters prepared for future analytics attribution.">
          <div style={{ display: 'grid', gap: 10 }}>
            <Field label="utm_source"><input value={utmSource} onChange={e => setUtmSource(e.target.value)} placeholder="instagram" /></Field>
            <Field label="utm_medium"><input value={utmMedium} onChange={e => setUtmMedium(e.target.value)} placeholder="social" /></Field>
            <Field label="utm_campaign"><input value={utmCampaign} onChange={e => setUtmCampaign(e.target.value)} placeholder="matchday-2026" /></Field>
            <Field label="utm_content"><input value={utmContent} onChange={e => setUtmContent(e.target.value)} placeholder="hero-cta" /></Field>
            <div style={{ background: '#f4f4f5', padding: 10, borderRadius: 6, fontSize: 12, wordBreak: 'break-all' }}>
              <code>{previewUrl}</code>
            </div>
            <button type="button" className="catalog-button" onClick={() => {
              navigator.clipboard?.writeText(previewUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}><Copy size={14} />{copied ? 'Copied URL' : 'Copy campaign URL'}</button>
          </div>
        </Section>
      </div>
    </div>
  </div>;
}

export function FlashSalesWorkspace({
  initialMarketing,
  catalogue,
  discounts,
  storefront,
}: {
  initialMarketing: MarketingState;
  catalogue: Catalogue;
  discounts: DiscountsState;
  storefront: StorefrontCmsState;
}) {
  const { marketing, pending, feedback, mutate, setNotice } = useMarketingMutation(initialMarketing);
  const [editing, setEditing] = useState<FlashSale | 'new' | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [productIds, setProductIds] = useState<string[]>([]);
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [discountId, setDiscountId] = useState('');
  const [bannerId, setBannerId] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('/shop');
  const [showCountdown, setShowCountdown] = useState(true);
  const [maxQty, setMaxQty] = useState<number | null>(null);
  const [active, setActive] = useState(true);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('09:00');
  const [endDate, setEndDate] = useState(new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [endTime, setEndTime] = useState('21:00');

  function openEditor(sale: FlashSale | 'new') {
    if (sale === 'new') {
      setName(''); setTitle(''); setDescription('');
      setProductIds(catalogue.products[0] ? [catalogue.products[0].id] : []);
      setCollectionIds([]); setDiscountId(''); setBannerId('');
      setDestinationUrl('/shop'); setShowCountdown(true); setMaxQty(null); setActive(true);
    } else {
      const sp = isoToEatParts(sale.startAt);
      const ep = isoToEatParts(sale.endAt);
      setName(sale.name); setTitle(sale.title); setDescription(sale.description);
      setProductIds(sale.productIds); setCollectionIds(sale.collectionIds);
      setDiscountId(sale.discountId); setBannerId(sale.bannerId);
      setDestinationUrl(sale.destinationUrl); setShowCountdown(sale.showCountdown);
      setMaxQty(sale.maxEligibleQuantity); setActive(sale.active);
      setStartDate(sp.date); setStartTime(sp.time); setEndDate(ep.date); setEndTime(ep.time);
    }
    setEditing(sale);
  }

  async function saveSale() {
    const startAt = eatDateTimeToIso(startDate, startTime);
    const endAt = eatDateTimeToIso(endDate, endTime);
    if (!startAt || !endAt) {
      setNotice({ text: 'Provide both start and end date/time.', error: true });
      return;
    }
    const res = await mutate('save-flash-sale', {
      id: editing && editing !== 'new' ? editing.id : undefined,
      name, title, description, productIds, collectionIds, discountId, bannerId,
      destinationUrl, showCountdown, maxEligibleQuantity: maxQty, active, startAt, endAt,
    }, 'Flash sale saved.');
    if (res.ok) setEditing(null);
  }

  const nowIso = new Date(nowMs).toISOString();
  const formatRemaining = (endIso: string) => {
    const diff = Math.max(0, Date.parse(endIso) - nowMs);
    if (diff === 0) return 'Ended (00:00:00)';
    const hrs = Math.floor(diff / 3_600_000);
    const mins = Math.floor((diff % 3_600_000) / 60_000);
    const secs = Math.floor((diff % 60_000) / 1000);
    return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  };

  return <div className="catalog-listing">
    <PageHeading
      title="Flash sales"
      description="Time-bounded storefront sales with real countdown timers. Expired flash sales automatically stop applying linked discounts and never auto-restart."
      actions={<button type="button" className="catalog-button catalog-primary" onClick={() => openEditor('new')}><Plus size={15} />Create flash sale</button>}
    />
    <MarketingSubnav />
    {feedback}

    <section className="admin-panel catalog-table-panel">
      {marketing.flashSales.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Sale name</th>
            <th>Eligible items</th>
            <th>Linked discount</th>
            <th>Start ({STORE_TIMEZONE})</th>
            <th>End</th>
            <th>Countdown</th>
            <th>Status</th>
            <th>Actions</th>
          </tr></thead>
          <tbody>
            {marketing.flashSales.map(sale => {
              const eff = effectiveFlashSaleStatus(sale, nowIso);
              const disc = discounts.discounts.find(d => d.id === sale.discountId);
              const tone = eff === 'active' ? 'success' : eff === 'scheduled' ? 'warning' : 'neutral';
              return <tr key={sale.id}>
                <th scope="row">
                  <strong>{sale.name}</strong>
                  <div><small>{sale.title}</small></div>
                </th>
                <td>{sale.productIds.length} product(s) · {sale.collectionIds.length} collection(s)</td>
                <td>{disc ? <Link href={`/admin/discounts/${disc.id}`}>{disc.code || disc.name}</Link> : '—'}</td>
                <td>{formatEat.format(new Date(sale.startAt))}</td>
                <td>{formatEat.format(new Date(sale.endAt))}</td>
                <td><code>{eff === 'active' ? formatRemaining(sale.endAt) : eff === 'scheduled' ? 'Starts soon' : 'Expired'}</code></td>
                <td><span className="admin-status" data-tone={tone}><i aria-hidden="true" />{eff}</span></td>
                <td>
                  <div className="catalog-actions">
                    <button type="button" className="catalog-button" onClick={() => openEditor(sale)}>Edit</button>
                    <button type="button" className="catalog-button catalog-danger" disabled={pending} onClick={() => mutate('delete-flash-sale', { flashSaleId: sale.id }, 'Flash sale removed.')}><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No flash sales configured</strong>
        <p>Create a time-bounded flash sale and add a Flash Sale section in the Homepage Editor to display a verified countdown on the storefront.</p>
      </div>}
    </section>

    {editing && <Drawer
      title={editing === 'new' ? 'Create flash sale' : `Edit ${editing.name}`}
      onClose={() => setEditing(null)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => setEditing(null)}>Cancel</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={saveSale}>{pending ? 'Saving…' : 'Save flash sale'}</button>
      </>}
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <Field label="Internal sale name"><input value={name} onChange={e => setName(e.target.value)} placeholder="Matchday Weekend Flash" /></Field>
        <Field label="Customer-facing title"><input value={title} onChange={e => setTitle(e.target.value)} placeholder="Matchday Flash Sale" /></Field>
        <Field label="Description"><textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} /></Field>
        <Field label="Associated discount">
          <select value={discountId} onChange={e => setDiscountId(e.target.value)}>
            <option value="">None</option>
            {discounts.discounts.filter(d => d.status !== 'archived').map(d => <option key={d.id} value={d.id}>{d.name} {d.code ? `(${d.code})` : '(Auto)'}</option>)}
          </select>
        </Field>
        <Field label="Promotional banner">
          <select value={bannerId} onChange={e => setBannerId(e.target.value)}>
            <option value="">None</option>
            {storefront.banners.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </Field>
        <Field label="Storefront destination"><input value={destinationUrl} onChange={e => setDestinationUrl(e.target.value)} /></Field>
        <Amount label="Max eligible quantity per order (optional)" value={maxQty} optional onChange={setMaxQty} />
        <div className="catalog-fields">
          <Field label="Start date"><input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} /></Field>
          <Field label="Start time"><input type="time" value={startTime} onChange={e => setStartTime(e.target.value)} /></Field>
          <Field label="End date"><input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} /></Field>
          <Field label="End time"><input type="time" value={endTime} onChange={e => setEndTime(e.target.value)} /></Field>
        </div>
        <Check label="Show real-time countdown timer on storefront" checked={showCountdown} onChange={setShowCountdown} />
        <Check label="Sale enabled" checked={active} onChange={setActive} />
        <div>
          <strong style={{ fontSize: 12 }}>Eligible products</strong>
          <div style={{ maxHeight: 140, overflowY: 'auto', display: 'grid', gap: 4, marginTop: 4 }}>
            {catalogue.products.map(p => (
              <Check key={p.id} label={p.name} checked={productIds.includes(p.id)}
                onChange={() => setProductIds(productIds.includes(p.id) ? productIds.filter(x => x !== p.id) : [...productIds, p.id])} />
            ))}
          </div>
        </div>
        <div>
          <strong style={{ fontSize: 12 }}>Eligible collections</strong>
          <div style={{ display: 'grid', gap: 4, marginTop: 4 }}>
            {catalogue.collections.map(c => (
              <Check key={c.id} label={c.name} checked={collectionIds.includes(c.id)}
                onChange={() => setCollectionIds(collectionIds.includes(c.id) ? collectionIds.filter(x => x !== c.id) : [...collectionIds, c.id])} />
            ))}
          </div>
        </div>
      </div>
    </Drawer>}
  </div>;
}

export function SubscribersWorkspace({
  initialMarketing,
  customers,
}: {
  initialMarketing: MarketingState;
  customers: CustomersState;
}) {
  const { marketing, pending, feedback, mutate } = useMarketingMutation(initialMarketing);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newConsent, setNewConsent] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [historySub, setHistorySub] = useState<NewsletterSubscriber | null>(null);

  const summary = summarizeMarketing(marketing);
  const rows = marketing.subscribers.filter(s => {
    if (statusFilter && s.status !== statusFilter) return false;
    if (query.trim() && !s.email.includes(query.trim().toLowerCase())) return false;
    return true;
  });

  return <div className="catalog-listing">
    <PageHeading
      title="Newsletter subscribers"
      description="Manage verified marketing consent records. Subscriber exports are treated as sensitive administrative operations."
      actions={<>
        <a className="catalog-button" href="/admin-api/marketing?format=subscribers-csv"><ArrowDownToLine size={15} />Export subscribers (CSV)</a>
        <button type="button" className="catalog-button catalog-primary" onClick={() => setAddOpen(true)}><Plus size={15} />Record subscriber</button>
      </>}
    />
    <MarketingSubnav />
    {feedback}

    <dl className="inv-summary" aria-label="Subscribers summary">
      <div className="inv-stat"><dt>Total contacts</dt><dd>{summary.totalSubscribers}</dd><small>Local dev store</small></div>
      <div className="inv-stat"><dt>Active subscriptions</dt><dd>{summary.activeSubscribers}</dd><small>Explicit consent</small></div>
      <div className="inv-stat"><dt>Unsubscribed</dt><dd>{summary.unsubscribedCount}</dd><small>Opted out</small></div>
      <div className="inv-stat"><dt>New (last 30 days)</dt><dd>{summary.newSubscribersInPeriod}</dd><small>Recorded signups</small></div>
    </dl>

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search email address" />
        </label>
        <div className="catalog-actions">
          <Field label="Status"><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">All</option>
            <option value="subscribed">Subscribed</option>
            <option value="unsubscribed">Unsubscribed</option>
          </select></Field>
        </div>
      </div>

      {rows.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Email address</th>
            <th>Customer profile</th>
            <th>Status</th>
            <th>Source</th>
            <th>Consent date</th>
            <th>Updated</th>
            <th>Actions</th>
          </tr></thead>
          <tbody>
            {rows.map(sub => {
              const cust = sub.customerId ? customers.customers.find(c => c.id === sub.customerId) : undefined;
              return <tr key={sub.id}>
                <th scope="row"><code>{sub.email}</code></th>
                <td>{cust ? <Link href={`/admin/customers/${cust.id}`}>{cust.firstName} {cust.lastName}</Link> : 'Guest subscriber'}</td>
                <td><span className="admin-status" data-tone={sub.status === 'subscribed' ? 'success' : 'neutral'}><i aria-hidden="true" />{sub.status}</span></td>
                <td>{sub.source}</td>
                <td>{formatEat.format(new Date(sub.consentedAt))}</td>
                <td>{formatEat.format(new Date(sub.updatedAt))}</td>
                <td>
                  <div className="catalog-actions">
                    <button type="button" className="catalog-button" onClick={() => setHistorySub(sub)}><History size={14} />Consent log</button>
                    {sub.status === 'subscribed' && (
                      <button type="button" className="catalog-button" disabled={pending} onClick={() => mutate('unsubscribe', { subscriberId: sub.id }, `Unsubscribed ${sub.email}.`)}>
                        <UserX size={14} />Unsubscribe
                      </button>
                    )}
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No newsletter subscribers yet</strong>
        <p>Subscribers who opt in from the storefront newsletter form or are recorded with explicit consent appear here.</p>
      </div>}
    </section>

    {addOpen && <Drawer
      title="Record newsletter subscriber (development)"
      onClose={() => setAddOpen(false)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => setAddOpen(false)}>Cancel</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={async () => {
          const res = await mutate('subscribe', { email: newEmail, explicitConsent: newConsent, note: newNote }, 'Subscriber recorded.');
          if (res.ok) { setNewEmail(''); setNewConsent(false); setNewNote(''); setAddOpen(false); }
        }}>Save subscriber</button>
      </>}
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <Field label="Email address" hint="Use synthetic test emails in local development">
          <input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="supporter@example.tz" />
        </Field>
        <Field label="Consent note"><input value={newNote} onChange={e => setNewNote(e.target.value)} placeholder="Written opt-in confirmed" /></Field>
        <Check label="Customer explicitly consented to receive marketing updates" checked={newConsent} onChange={setNewConsent} />
      </div>
    </Drawer>}

    {historySub && <Drawer title={`Consent history — ${historySub.email}`} onClose={() => setHistorySub(null)}>
      <div style={{ display: 'grid', gap: 10 }}>
        {historySub.events.map(ev => (
          <div key={ev.id} style={{ border: '1px solid #e5e7eb', borderRadius: 6, padding: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
              <strong>{ev.action.toUpperCase()}</strong>
              <span>{formatEat.format(new Date(ev.at))}</span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: '#52525b' }}>Source: {ev.source} · {ev.note}</p>
          </div>
        ))}
      </div>
    </Drawer>}
  </div>;
}
