'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownToLine, Copy, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import { formatPrice } from '../../lib/commerce';
import type { CustomersState } from '../../lib/customers/model';
import {
  customerEligibilityScopes,
  defaultBuyXGetY,
  defaultEligibility,
  discountMethods,
  discountRecordStatuses,
  discountTypes,
  eatDateTimeToIso,
  effectiveDiscountStatus,
  evaluateBasketDiscounts,
  isoToEatParts,
  productEligibilityScopes,
  STORE_TIMEZONE,
  summarizeDiscounts,
  type BuyXGetYConfig,
  type Discount,
  type DiscountCombinations,
  type DiscountEligibility,
  type DiscountMethod,
  type DiscountRecordStatus,
  type DiscountsState,
  type DiscountType,
  type DiscountUsageLimits,
  type EffectiveDiscountStatus,
} from '../../lib/discounts/model';
import { exportDiscountsCsv } from '../../lib/discounts/operations';
import { Amount, Check, ConfirmDialog, Field, PageHeading, Section, useUnsavedChanges } from '../catalogue/Controls';
import { downloadText } from '../inventory/InventoryShell';

const typeMap = new Map<string, string>(discountTypes);
const formatEat = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: STORE_TIMEZONE });

export function DiscountStatusBadge({ status }: { status: EffectiveDiscountStatus }) {
  const tone = status === 'active' ? 'success'
    : status === 'scheduled' ? 'warning'
      : status === 'expired' ? 'danger'
        : 'neutral';
  const label = status.charAt(0).toUpperCase() + status.slice(1);
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{label}</span>;
}

function formatDiscountValue(d: Discount): string {
  if (d.type === 'percentage-products' || d.type === 'percentage-order') return `${d.value}% off`;
  if (d.type === 'fixed-products' || d.type === 'fixed-order') return `${formatPrice(d.value)} off`;
  if (d.type === 'free-delivery') return d.maxDeliveryFeeCovered ? `Free delivery (≤ ${formatPrice(d.maxDeliveryFeeCovered)})` : 'Free delivery';
  const rLabel = d.bxgy.rewardType === 'free' ? 'free' : `${d.bxgy.rewardPercent}% off`;
  return `Buy ${d.bxgy.qualifyingQuantity}, Get ${d.bxgy.rewardQuantity} (${rLabel})`;
}

function describeEligibility(d: Discount, catalogue: Catalogue, customers: CustomersState): string {
  const scope = d.eligibility.productScope;
  let prod = 'All products';
  if (scope === 'products') prod = `${d.eligibility.productIds.length} product(s)`;
  else if (scope === 'variants') prod = `${d.eligibility.variantIds.length} variant(s)`;
  else if (scope === 'collections') {
    const names = catalogue.collections.filter(c => d.eligibility.collectionIds.includes(c.id)).map(c => c.name);
    prod = names.length ? names.join(', ') : 'Selected collections';
  } else if (scope === 'teams') prod = `${d.eligibility.teamIds.length} team(s)`;
  else if (scope === 'brands') prod = `${d.eligibility.brandIds.length} brand(s)`;
  else if (scope === 'categories') prod = d.eligibility.categories.join(', ') || 'Categories';

  let cust = 'All customers';
  if (d.eligibility.customerScope === 'segments') {
    const segs = customers.segments.filter(s => d.eligibility.segmentIds.includes(s.id)).map(s => s.name);
    cust = segs.length ? segs.join(', ') : 'Segments';
  } else if (d.eligibility.customerScope !== 'all') {
    cust = customerEligibilityScopes.find(([id]) => id === d.eligibility.customerScope)?.[1] ?? d.eligibility.customerScope;
  }
  return `${prod} · ${cust}`;
}

export function useDiscountsMutation(initial: DiscountsState) {
  const [discountsState, setDiscountsState] = useState(initial);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const router = useRouter();

  async function mutate(action: string, payload: unknown, successText: string) {
    if (pending) return { ok: false as const };
    setPending(true);
    setNotice(undefined);
    try {
      const res = await fetch('/admin-api/discounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: discountsState.revision, action, payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ text: data.error || 'Unable to save discount.', error: true });
        return { ok: false as const, error: data.error as string };
      }
      if (data.discounts) setDiscountsState(data.discounts);
      setNotice({ text: successText });
      router.refresh();
      return { ok: true as const, discounts: data.discounts as DiscountsState, meta: data.meta as { discount?: Discount } | undefined };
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

  return { discountsState, pending, feedback, mutate, setNotice };
}

export function DiscountsListing({
  initialDiscounts,
  catalogue,
  customers,
}: {
  initialDiscounts: DiscountsState;
  catalogue: Catalogue;
  customers: CustomersState;
}) {
  const { discountsState, pending, feedback, mutate } = useDiscountsMutation(initialDiscounts);
  const [tab, setTab] = useState<'all' | EffectiveDiscountStatus>('all');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [collectionFilter, setCollectionFilter] = useState('');
  const [segmentFilter, setSegmentFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Discount | null>(null);
  const router = useRouter();

  const nowIso = new Date().toISOString();
  const summary = summarizeDiscounts(discountsState, nowIso);
  const activeRedemptions = discountsState.redemptions.filter(r => r.status === 'active');

  const visibleRows = discountsState.discounts.filter(d => {
    const eff = effectiveDiscountStatus(d, nowIso);
    if (tab === 'all' && eff === 'archived') return false;
    if (tab !== 'all' && eff !== tab) return false;
    if (typeFilter && d.type !== typeFilter) return false;
    if (productFilter && d.eligibility.productScope === 'products' && !d.eligibility.productIds.includes(productFilter)) return false;
    if (productFilter && d.eligibility.productScope !== 'all' && d.eligibility.productScope !== 'products') return false;
    if (collectionFilter && d.eligibility.productScope === 'collections' && !d.eligibility.collectionIds.includes(collectionFilter)) return false;
    if (segmentFilter && (!d.eligibility.segmentIds.includes(segmentFilter))) return false;
    if (from && d.startAt.slice(0, 10) < from) return false;
    if (to && d.startAt.slice(0, 10) > to) return false;
    if (query.trim()) {
      const hay = `${d.name} ${d.title} ${d.code} ${d.description}`.toLowerCase();
      if (!hay.includes(query.trim().toLowerCase())) return false;
    }
    return true;
  });

  return <div className="catalog-listing">
    <PageHeading
      title="Discounts"
      description="Create promotional offers and manage how customers save on their orders."
      actions={<>
        <button type="button" className="catalog-button" onClick={() => downloadText('jerseytz-discounts.csv', exportDiscountsCsv(discountsState))}>
          <ArrowDownToLine size={15} />Export discounts
        </button>
        <Link className="catalog-button" href="/admin/marketing">Campaigns</Link>
        <Link className="catalog-button catalog-primary" href="/admin/discounts/new"><Plus size={15} />Create discount</Link>
      </>}
    />
    {feedback}

    <dl className="inv-summary" aria-label="Discounts summary">
      <div className="inv-stat"><dt>Active discounts</dt><dd>{summary.activeCount}</dd><small>Currently redeemable</small></div>
      <div className="inv-stat"><dt>Scheduled discounts</dt><dd>{summary.scheduledCount}</dd><small>Future start time ({STORE_TIMEZONE})</small></div>
      <div className="inv-stat"><dt>Discount redemptions</dt><dd>{summary.redemptionCount}</dd><small>Completed / active orders</small></div>
      <div className="inv-stat"><dt>Total recorded discount value</dt><dd>{formatPrice(summary.totalDiscountValue)}</dd><small>Actual order savings</small></div>
    </dl>

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-tabs" role="group" aria-label="Discount status tabs">
        {([
          ['all', 'All discounts', discountsState.discounts.filter(d => d.status !== 'archived').length],
          ['active', 'Active', summary.activeCount],
          ['scheduled', 'Scheduled', summary.scheduledCount],
          ['expired', 'Expired', summary.expiredCount],
          ['draft', 'Draft', summary.draftCount],
          ['disabled', 'Disabled', summary.disabledCount],
        ] as const).map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}<span>{count}</span>
          </button>
        ))}
      </div>

      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={query} placeholder="Search discount name or code (e.g. MATCHDAY10)" onChange={e => setQuery(e.target.value)} />
        </label>
        <div className="catalog-actions">
          <Field label="Type"><select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="">All types</option>
            {discountTypes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></Field>
          <Field label="Product"><select value={productFilter} onChange={e => setProductFilter(e.target.value)}>
            <option value="">Any product</option>
            {catalogue.products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></Field>
          <Field label="Collection"><select value={collectionFilter} onChange={e => setCollectionFilter(e.target.value)}>
            <option value="">Any collection</option>
            {catalogue.collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></Field>
          {customers.segments.length > 0 && <Field label="Segment"><select value={segmentFilter} onChange={e => setSegmentFilter(e.target.value)}>
            <option value="">Any segment</option>
            {customers.segments.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></Field>}
          <Field label="Start from"><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></Field>
          <Field label="Start to"><input type="date" value={to} onChange={e => setTo(e.target.value)} /></Field>
        </div>
      </div>

      {visibleRows.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Discount & code</th>
            <th>Type</th>
            <th>Value</th>
            <th>Eligibility</th>
            <th>Status</th>
            <th className="inv-num">Usage</th>
            <th>Start ({STORE_TIMEZONE})</th>
            <th>End</th>
            <th>Actions</th>
          </tr></thead>
          <tbody>
            {visibleRows.map(d => {
              const eff = effectiveDiscountStatus(d, nowIso);
              const used = activeRedemptions.filter(r => r.discountId === d.id).length;
              const cap = d.usageLimits.maxTotalUses ? ` / ${d.usageLimits.maxTotalUses}` : '';
              return <tr key={d.id}>
                <th scope="row">
                  <Link className="catalog-link" href={`/admin/discounts/${d.id}`}><strong>{d.name}</strong></Link>
                  <div>
                    {d.method === 'code'
                      ? <code>{d.code}</code>
                      : <small>Automatic promotion</small>}
                  </div>
                </th>
                <td>{typeMap.get(d.type) ?? d.type}</td>
                <td><strong>{formatDiscountValue(d)}</strong></td>
                <td><small>{describeEligibility(d, catalogue, customers)}</small></td>
                <td><DiscountStatusBadge status={eff} /></td>
                <td className="inv-num">{used}{cap}</td>
                <td>{formatEat.format(new Date(d.startAt))}</td>
                <td>{d.endAt ? formatEat.format(new Date(d.endAt)) : 'No end date'}</td>
                <td>
                  <div className="catalog-actions">
                    <Link className="catalog-button" href={`/admin/discounts/${d.id}`}>View / Edit</Link>
                    <button type="button" className="catalog-button" disabled={pending} onClick={async () => {
                      const res = await mutate('duplicate', { discountId: d.id }, `Duplicated "${d.name}" as draft.`);
                      if (res.ok && res.meta?.discount) router.push(`/admin/discounts/${res.meta.discount.id}`);
                    }}><Copy size={14} />Duplicate</button>
                    {d.status !== 'active' ? (
                      <button type="button" className="catalog-button" disabled={pending} onClick={() => mutate('status', { discountId: d.id, status: 'active' }, 'Discount activated.')}>Activate</button>
                    ) : (
                      <button type="button" className="catalog-button" disabled={pending} onClick={() => mutate('status', { discountId: d.id, status: 'disabled' }, 'Discount disabled.')}>Disable</button>
                    )}
                    {d.status === 'draft' && used === 0 ? (
                      <button type="button" className="catalog-button catalog-danger" disabled={pending} onClick={() => setDeleteTarget(d)}><Trash2 size={14} /></button>
                    ) : d.status !== 'archived' ? (
                      <button type="button" className="catalog-button" disabled={pending} onClick={() => mutate('status', { discountId: d.id, status: 'archived' }, 'Discount archived.')}>Archive</button>
                    ) : null}
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No matching discounts</strong>
        <p>Create a discount code or automatic promotion, or clear your search filters.</p>
      </div>}
    </section>

    {deleteTarget && <ConfirmDialog
      title="Delete draft discount?"
      action="Delete draft"
      danger
      pending={pending}
      cancel={() => setDeleteTarget(null)}
      confirm={async () => {
        await mutate('delete', { discountId: deleteTarget.id }, `Deleted draft "${deleteTarget.name}".`);
        setDeleteTarget(null);
      }}
    >
      <p>Permanently remove draft <strong>{deleteTarget.name}</strong>? Discounts with historical order redemptions are always preserved.</p>
    </ConfirmDialog>}
  </div>;
}

export function DiscountWorkspace({
  initialDiscounts,
  catalogue,
  customers,
  discountId,
}: {
  initialDiscounts: DiscountsState;
  catalogue: Catalogue;
  customers: CustomersState;
  discountId?: string;
}) {
  const { discountsState, pending, feedback, mutate, setNotice } = useDiscountsMutation(initialDiscounts);
  const existing = discountId ? discountsState.discounts.find(d => d.id === discountId) : undefined;
  const router = useRouter();

  const defaultStart = isoToEatParts(existing?.startAt ?? new Date().toISOString());
  const defaultEnd = isoToEatParts(existing?.endAt ?? null);

  const [name, setName] = useState(existing?.name ?? '');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [code, setCode] = useState(existing?.code ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [method, setMethod] = useState<DiscountMethod>(existing?.method ?? 'code');
  const [type, setType] = useState<DiscountType>(existing?.type ?? 'percentage-products');
  const [value, setValue] = useState<number | null>(existing?.value ?? 10);
  const [maxDeliveryCap, setMaxDeliveryCap] = useState<number | null>(existing?.maxDeliveryFeeCovered ?? 15000);
  const [bxgy, setBxgy] = useState<BuyXGetYConfig>(existing?.bxgy ?? defaultBuyXGetY());
  const [elig, setElig] = useState<DiscountEligibility>(existing?.eligibility ?? defaultEligibility());
  const [limits, setLimits] = useState<DiscountUsageLimits>(existing?.usageLimits ?? { maxTotalUses: null, maxUsesPerCustomer: null, onePerCustomer: false });
  const [combos, setCombos] = useState<DiscountCombinations>(existing?.combinations ?? { productDiscounts: false, orderDiscounts: false, deliveryDiscounts: true });
  const [status, setStatus] = useState<DiscountRecordStatus>(existing?.status ?? 'active');
  const [startDate, setStartDate] = useState(defaultStart.date || new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState(defaultStart.time || '00:00');
  const [hasEndDate, setHasEndDate] = useState(!!existing?.endAt);
  const [endDate, setEndDate] = useState(defaultEnd.date);
  const [endTime, setEndTime] = useState(defaultEnd.time || '23:59');
  const [pickerSearch, setPickerSearch] = useState('');
  const [dirty, setDirty] = useState(false);

  // Interactive Test Basket state
  const firstProd = catalogue.products[0];
  const [testLines, setTestLines] = useState<{ productId: string; variantId: string; quantity: number; withPrint: boolean }[]>(
    firstProd && firstProd.variants[0]
      ? [{ productId: firstProd.id, variantId: firstProd.variants[0].id, quantity: 2, withPrint: false }]
      : [],
  );
  const [testDeliveryFee, setTestDeliveryFee] = useState<number | null>(5000);
  const [testGuest, setTestGuest] = useState(true);

  const allowLeave = useUnsavedChanges(dirty);

  const draftDiscountForPreview: Discount = useMemo(() => ({
    id: existing?.id ?? 'preview-discount',
    name: name.trim() || 'Preview Discount',
    title: title.trim() || name.trim() || 'Preview Discount',
    code: method === 'code' ? (code.trim().toUpperCase() || 'PREVIEW') : '',
    description,
    method,
    type,
    value: value ?? 0,
    maxDeliveryFeeCovered: type === 'free-delivery' ? maxDeliveryCap : null,
    bxgy,
    eligibility: elig,
    usageLimits: limits,
    combinations: combos,
    status: 'active',
    startAt: '2020-01-01T00:00:00.000Z',
    endAt: null,
    campaignId: existing?.campaignId ?? '',
    flashSaleId: existing?.flashSaleId ?? '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }), [existing, name, title, code, description, method, type, value, maxDeliveryCap, bxgy, elig, limits, combos]);

  const previewEval = useMemo(() => {
    const evalLines = testLines.map((tl, idx) => {
      const p = catalogue.products.find(pr => pr.id === tl.productId);
      const v = p?.variants.find(vr => vr.id === tl.variantId);
      return {
        lineId: `test-${idx}`,
        productId: tl.productId,
        variantId: tl.variantId,
        quantity: tl.quantity,
        unitPrice: v?.price ?? p?.price ?? 0,
        personalizationFee: tl.withPrint && p?.personalization.enabled ? p.personalization.fee : 0,
      };
    });
    const tempState: DiscountsState = {
      revision: 0,
      sequence: 1,
      discounts: [draftDiscountForPreview],
      redemptions: discountsState.redemptions,
      processedKeys: [],
    };
    return evaluateBasketDiscounts({
      catalogue,
      discountsState: tempState,
      lines: evalLines,
      codes: method === 'code' ? [draftDiscountForPreview.code] : [],
      deliveryFee: testDeliveryFee ?? 0,
      customer: {
        isAuthenticated: !testGuest,
        customerId: !testGuest ? customers.customers[0]?.id : undefined,
        segmentIds: elig.segmentIds,
        completedOrderCount: elig.customerScope === 'returning' ? 2 : 0,
      },
    });
  }, [catalogue, testLines, draftDiscountForPreview, discountsState.redemptions, method, testDeliveryFee, testGuest, customers.customers, elig.segmentIds, elig.customerScope]);

  async function generateCode() {
    const res = await fetch('/admin-api/discounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'generate-code', payload: { prefix: 'JTZ' } }),
    });
    const data = await res.json().catch(() => ({}));
    if (data.code) {
      setCode(data.code);
      setDirty(true);
    }
  }

  async function saveForm() {
    const startAt = eatDateTimeToIso(startDate, startTime);
    const endAt = hasEndDate && endDate ? eatDateTimeToIso(endDate, endTime) : null;
    if (!startAt) {
      setNotice({ text: 'Select a valid start date and time.', error: true });
      return;
    }
    const res = await mutate('save', {
      id: existing?.id,
      name,
      title,
      code,
      description,
      method,
      type,
      value: value ?? 0,
      maxDeliveryFeeCovered: type === 'free-delivery' ? maxDeliveryCap : null,
      bxgy,
      eligibility: elig,
      usageLimits: limits,
      combinations: combos,
      status,
      startAt,
      endAt,
    }, existing ? 'Discount updated.' : 'Discount created.');
    if (res.ok) {
      setDirty(false);
      allowLeave.current = true;
      if (!existing && res.meta?.discount) {
        router.push(`/admin/discounts/${res.meta.discount.id}`);
      }
    }
  }

  const redemptions = existing ? discountsState.redemptions.filter(r => r.discountId === existing.id) : [];
  const activeRedemptions = redemptions.filter(r => r.status === 'active');

  const toggleId = (list: string[], id: string) =>
    list.includes(id) ? list.filter(x => x !== id) : [...list, id];

  return <div className="catalog-listing">
    <PageHeading
      title={existing ? existing.name : 'Create discount'}
      description={existing ? `${typeMap.get(existing.type)} · ${existing.method === 'code' ? `Code ${existing.code}` : 'Automatic promotion'}` : 'Configure discount type, eligibility, combination rules and schedule.'}
      back={{ href: '/admin/discounts', label: 'Discounts' }}
      actions={<>
        {existing && <>
          <DiscountStatusBadge status={effectiveDiscountStatus(existing)} />
          <button type="button" className="catalog-button" disabled={pending} onClick={async () => {
            const dup = await mutate('duplicate', { discountId: existing.id }, 'Created draft copy.');
            if (dup.ok && dup.meta?.discount) router.push(`/admin/discounts/${dup.meta.discount.id}`);
          }}><Copy size={14} />Duplicate</button>
        </>}
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={saveForm}>
          {pending ? 'Saving…' : existing ? 'Save changes' : 'Save discount'}
        </button>
      </>}
    />
    {feedback}

    {existing && <dl className="inv-summary" aria-label="Discount performance">
      <div className="inv-stat"><dt>Recorded redemptions</dt><dd>{activeRedemptions.length}</dd><small>{existing.usageLimits.maxTotalUses ? `Limit: ${existing.usageLimits.maxTotalUses}` : 'Unlimited total uses'}</small></div>
      <div className="inv-stat"><dt>Recorded discount value</dt><dd>{formatPrice(activeRedemptions.reduce((s, r) => s + r.totalDiscount, 0))}</dd><small>Historical order snapshots preserved</small></div>
      <div className="inv-stat"><dt>Method</dt><dd>{existing.method === 'code' ? existing.code : 'Automatic'}</dd><small>{typeMap.get(existing.type)}</small></div>
      <div className="inv-stat"><dt>Associated campaign</dt><dd>{existing.campaignId || 'None'}</dd><small>{existing.campaignId ? <Link href={`/admin/marketing/campaigns/${existing.campaignId}`}>Open campaign</Link> : 'Standalone'}</small></div>
    </dl>}

    <div className="catalog-form-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 16 }}>
        <Section title="1. Discount type & method" description="Choose how this promotion calculates savings and whether customers enter a code or receive it automatically.">
          <div className="catalog-fields">
            <Field label="Discount type">
              <select value={type} onChange={e => { setType(e.target.value as DiscountType); setDirty(true); }}>
                {discountTypes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </Field>
            <Field label="Application method">
              <select value={method} onChange={e => { setMethod(e.target.value as DiscountMethod); setDirty(true); }}>
                {discountMethods.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </Field>
            <Field label="Internal discount name" hint="Shown in Admin and reports">
              <input value={name} onChange={e => { setName(e.target.value); setDirty(true); }} placeholder="e.g. Matchday 15% Off National Kits" />
            </Field>
            <Field label="Customer-facing title" hint="Displayed in shopping bag and order summary">
              <input value={title} onChange={e => { setTitle(e.target.value); setDirty(true); }} placeholder="e.g. Matchday 15% Savings" />
            </Field>
            {method === 'code' && <Field label="Discount code" hint="Normalized to uppercase without spaces">
              <div style={{ display: 'flex', gap: 8 }}>
                <input value={code} onChange={e => { setCode(e.target.value.toUpperCase()); setDirty(true); }} placeholder="MATCHDAY15" style={{ flex: 1 }} />
                <button type="button" className="catalog-button" onClick={generateCode}><Sparkles size={14} />Generate</button>
              </div>
            </Field>}
            <Field label="Publication status">
              <select value={status} onChange={e => { setStatus(e.target.value as DiscountRecordStatus); setDirty(true); }}>
                {discountRecordStatuses.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Description">
            <textarea rows={2} value={description} onChange={e => { setDescription(e.target.value); setDirty(true); }} placeholder="Optional operational notes or terms summary" />
          </Field>
        </Section>

        <Section title="2. Discount value" description="All currency calculations use integer TZS amounts and prevent negative line or order totals.">
          {(type === 'percentage-products' || type === 'percentage-order') && (
            <Amount label="Percentage off (1–100%)" value={value} onChange={v => { setValue(v); setDirty(true); }} />
          )}
          {(type === 'fixed-products' || type === 'fixed-order') && (
            <Amount label={type === 'fixed-products' ? 'Fixed TZS off each eligible jersey' : 'Fixed TZS off order'} value={value} onChange={v => { setValue(v); setDirty(true); }} />
          )}
          {type === 'free-delivery' && (
            <Amount label="Maximum delivery fee covered (TZS, optional)" value={maxDeliveryCap} optional onChange={v => { setMaxDeliveryCap(v); setDirty(true); }} />
          )}
          {type === 'buy-x-get-y' && <div className="catalog-fields">
            <Amount label="Customer buys quantity (X)" value={bxgy.qualifyingQuantity} onChange={v => { setBxgy({ ...bxgy, qualifyingQuantity: v ?? 1 }); setDirty(true); }} />
            <Field label="Qualifying items">
              <select value={bxgy.qualifyingScope} onChange={e => { setBxgy({ ...bxgy, qualifyingScope: e.target.value as BuyXGetYConfig['qualifyingScope'], qualifyingIds: [] }); setDirty(true); }}>
                <option value="all">Any jersey in catalogue</option>
                <option value="products">Selected products</option>
                <option value="collections">Selected collections</option>
              </select>
            </Field>
            <Amount label="Customer gets quantity (Y)" value={bxgy.rewardQuantity} onChange={v => { setBxgy({ ...bxgy, rewardQuantity: v ?? 1 }); setDirty(true); }} />
            <Field label="Reward discount">
              <select value={bxgy.rewardType} onChange={e => { setBxgy({ ...bxgy, rewardType: e.target.value as 'free' | 'percentage' }); setDirty(true); }}>
                <option value="free">Free (100% off reward item)</option>
                <option value="percentage">Percentage off reward item</option>
              </select>
            </Field>
            {bxgy.rewardType === 'percentage' && <Amount label="Reward percentage (1–100%)" value={bxgy.rewardPercent} onChange={v => { setBxgy({ ...bxgy, rewardPercent: v ?? 50 }); setDirty(true); }} />}
            <Amount label="Max applications per order (optional)" value={bxgy.maxApplications} optional onChange={v => { setBxgy({ ...bxgy, maxApplications: v }); setDirty(true); }} />
          </div>}
          <Check
            label="Include jersey personalization printing fees in discount calculation (off by default)"
            checked={elig.includePersonalizationFees}
            onChange={checked => { setElig({ ...elig, includePersonalizationFees: checked }); setDirty(true); }}
          />
        </Section>

        <Section title="3. Product & minimum eligibility" description="Scope which catalogue items qualify and set optional minimum purchase thresholds.">
          <div className="catalog-fields">
            <Field label="Applies to">
              <select value={elig.productScope} onChange={e => { setElig({ ...elig, productScope: e.target.value as DiscountEligibility['productScope'] }); setDirty(true); }}>
                {productEligibilityScopes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </Field>
            <Field label="Minimum purchase requirement">
              <select value={elig.minRequirementType} onChange={e => { setElig({ ...elig, minRequirementType: e.target.value as DiscountEligibility['minRequirementType'] }); setDirty(true); }}>
                <option value="none">No minimum requirement</option>
                <option value="subtotal">Minimum purchase amount (TZS)</option>
                <option value="quantity">Minimum item quantity</option>
              </select>
            </Field>
            {elig.minRequirementType === 'subtotal' && <Amount label="Minimum subtotal (TZS)" value={elig.minSubtotal} onChange={v => { setElig({ ...elig, minSubtotal: v }); setDirty(true); }} />}
            {elig.minRequirementType === 'quantity' && <Amount label="Minimum quantity" value={elig.minQuantity} onChange={v => { setElig({ ...elig, minQuantity: v }); setDirty(true); }} />}
          </div>

          {elig.productScope !== 'all' && <div style={{ marginTop: 12 }}>
            <label className="catalog-search" style={{ marginBottom: 8 }}>
              <Search size={15} />
              <input type="search" value={pickerSearch} onChange={e => setPickerSearch(e.target.value)} placeholder="Filter eligible entities…" />
            </label>
            <div style={{ maxHeight: 190, overflowY: 'auto', border: '1px solid var(--admin-border, #e5e7eb)', padding: 10, borderRadius: 6, display: 'grid', gap: 6 }}>
              {elig.productScope === 'products' && catalogue.products
                .filter(p => !pickerSearch || p.name.toLowerCase().includes(pickerSearch.toLowerCase()))
                .map(p => <Check key={p.id} label={`${p.name} (${formatPrice(p.price)})`} checked={elig.productIds.includes(p.id)}
                  onChange={() => { setElig({ ...elig, productIds: toggleId(elig.productIds, p.id) }); setDirty(true); }} />)}
              {elig.productScope === 'variants' && catalogue.products.flatMap(p => p.variants.map(v => ({ p, v })))
                .filter(({ p, v }) => !pickerSearch || `${p.name} ${v.size} ${v.sku}`.toLowerCase().includes(pickerSearch.toLowerCase()))
                .map(({ p, v }) => <Check key={v.id} label={`${p.name} — Size ${v.size} (${v.sku})`} checked={elig.variantIds.includes(v.id)}
                  onChange={() => { setElig({ ...elig, variantIds: toggleId(elig.variantIds, v.id) }); setDirty(true); }} />)}
              {elig.productScope === 'collections' && catalogue.collections
                .filter(c => !pickerSearch || c.name.toLowerCase().includes(pickerSearch.toLowerCase()))
                .map(c => <Check key={c.id} label={c.name} checked={elig.collectionIds.includes(c.id)}
                  onChange={() => { setElig({ ...elig, collectionIds: toggleId(elig.collectionIds, c.id) }); setDirty(true); }} />)}
              {elig.productScope === 'teams' && catalogue.teams
                .filter(t => !pickerSearch || t.name.toLowerCase().includes(pickerSearch.toLowerCase()))
                .map(t => <Check key={t.id} label={`${t.name} (${t.type})`} checked={elig.teamIds.includes(t.id)}
                  onChange={() => { setElig({ ...elig, teamIds: toggleId(elig.teamIds, t.id) }); setDirty(true); }} />)}
              {elig.productScope === 'brands' && catalogue.brands
                .filter(b => !pickerSearch || b.name.toLowerCase().includes(pickerSearch.toLowerCase()))
                .map(b => <Check key={b.id} label={b.name} checked={elig.brandIds.includes(b.id)}
                  onChange={() => { setElig({ ...elig, brandIds: toggleId(elig.brandIds, b.id) }); setDirty(true); }} />)}
              {elig.productScope === 'categories' && (['national', 'club', 'retro'] as const).map(cat => (
                <Check key={cat} label={cat.toUpperCase()} checked={elig.categories.includes(cat)}
                  onChange={() => { setElig({ ...elig, categories: toggleId(elig.categories, cat) }); setDirty(true); }} />
              ))}
            </div>
          </div>}
        </Section>

        <Section title="4. Customer eligibility, usage limits & combinations" description="Identity-based per-customer limits require verified customer authentication in production; unverified guest contact fields are never trusted for identity limits.">
          <div className="catalog-fields">
            <Field label="Customer eligibility">
              <select value={elig.customerScope} onChange={e => { setElig({ ...elig, customerScope: e.target.value as DiscountEligibility['customerScope'] }); setDirty(true); }}>
                {customerEligibilityScopes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </Field>
            <Amount label="Max total redemptions (blank = unlimited)" value={limits.maxTotalUses} optional onChange={v => { setLimits({ ...limits, maxTotalUses: v }); setDirty(true); }} />
            <Amount label="Max uses per verified customer (optional)" value={limits.maxUsesPerCustomer} optional onChange={v => { setLimits({ ...limits, maxUsesPerCustomer: v }); setDirty(true); }} />
          </div>
          {elig.customerScope === 'segments' && customers.segments.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 8 }}>
              {customers.segments.map(seg => <Check key={seg.id} label={seg.name} checked={elig.segmentIds.includes(seg.id)}
                onChange={() => { setElig({ ...elig, segmentIds: toggleId(elig.segmentIds, seg.id) }); setDirty(true); }} />)}
            </div>
          )}
          {elig.customerScope === 'customers' && customers.customers.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 8 }}>
              {customers.customers.slice(0, 15).map(c => <Check key={c.id} label={`${c.firstName} ${c.lastName} (${c.phone})`} checked={elig.customerIds.includes(c.id)}
                onChange={() => { setElig({ ...elig, customerIds: toggleId(elig.customerIds, c.id) }); setDirty(true); }} />)}
            </div>
          )}
          <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
            <Check label="Allow guest checkout when customer scope is All customers" checked={elig.allowGuests} onChange={v => { setElig({ ...elig, allowGuests: v }); setDirty(true); }} />
            <Check label="Limit to one redemption per verified customer account" checked={limits.onePerCustomer} onChange={v => { setLimits({ ...limits, onePerCustomer: v }); setDirty(true); }} />
          </div>
          <hr style={{ border: 0, borderTop: '1px solid #e5e7eb', margin: '12px 0' }} />
          <strong style={{ fontSize: 13 }}>Combination rules (stacking)</strong>
          <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
            <Check label="Can combine with other product discounts" checked={combos.productDiscounts} onChange={v => { setCombos({ ...combos, productDiscounts: v }); setDirty(true); }} />
            <Check label="Can combine with order discounts" checked={combos.orderDiscounts} onChange={v => { setCombos({ ...combos, orderDiscounts: v }); setDirty(true); }} />
            <Check label="Can combine with free delivery discounts" checked={combos.deliveryDiscounts} onChange={v => { setCombos({ ...combos, deliveryDiscounts: v }); setDirty(true); }} />
          </div>
        </Section>

        <Section title={`5. Active dates (${STORE_TIMEZONE})`} description="All promotion timestamps are evaluated in East Africa Time (UTC+03:00).">
          <div className="catalog-fields">
            <Field label="Start date"><input type="date" value={startDate} onChange={e => { setStartDate(e.target.value); setDirty(true); }} /></Field>
            <Field label="Start time"><input type="time" value={startTime} onChange={e => { setStartTime(e.target.value); setDirty(true); }} /></Field>
          </div>
          <Check label="Set an expiration date and time" checked={hasEndDate} onChange={v => { setHasEndDate(v); setDirty(true); }} />
          {hasEndDate && <div className="catalog-fields" style={{ marginTop: 8 }}>
            <Field label="End date"><input type="date" value={endDate} onChange={e => { setEndDate(e.target.value); setDirty(true); }} /></Field>
            <Field label="End time"><input type="time" value={endTime} onChange={e => { setEndTime(e.target.value); setDirty(true); }} /></Field>
          </div>}
        </Section>
      </div>

      <div style={{ display: 'grid', gap: 16, position: 'sticky', top: 16 }}>
        <Section title="Test basket preview" description="Simulates this exact configuration using the shared JerseyTZ discount engine.">
          <div style={{ display: 'grid', gap: 10 }}>
            {testLines.map((tl, idx) => {
              const prod = catalogue.products.find(p => p.id === tl.productId);
              const ineligReason = previewEval.ineligibleLineReasons[`test-${idx}`];
              return <div key={idx} style={{ border: '1px solid #e5e7eb', borderRadius: 6, padding: 10, display: 'grid', gap: 8 }}>
                <Field label={`Item ${idx + 1}`}>
                  <select value={tl.productId} onChange={e => {
                    const p = catalogue.products.find(pr => pr.id === e.target.value);
                    const next = [...testLines];
                    next[idx] = { ...tl, productId: e.target.value, variantId: p?.variants[0]?.id ?? '' };
                    setTestLines(next);
                  }}>
                    {catalogue.products.map(p => <option key={p.id} value={p.id}>{p.name} ({formatPrice(p.price)})</option>)}
                  </select>
                </Field>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, alignItems: 'end' }}>
                  <Field label="Size">
                    <select value={tl.variantId} onChange={e => {
                      const next = [...testLines];
                      next[idx] = { ...tl, variantId: e.target.value };
                      setTestLines(next);
                    }}>
                      {(prod?.variants ?? []).map(v => <option key={v.id} value={v.id}>{v.size}</option>)}
                    </select>
                  </Field>
                  <Field label="Qty">
                    <input type="number" min="1" max="20" value={tl.quantity} onChange={e => {
                      const next = [...testLines];
                      next[idx] = { ...tl, quantity: Math.max(1, Number(e.target.value) || 1) };
                      setTestLines(next);
                    }} />
                  </Field>
                  <button type="button" className="catalog-button" onClick={() => setTestLines(testLines.filter((_, i) => i !== idx))}>Remove</button>
                </div>
                {prod?.personalization.enabled && (
                  <Check label={`Add printing (+${formatPrice(prod.personalization.fee)}/unit)`} checked={tl.withPrint} onChange={checked => {
                    const next = [...testLines];
                    next[idx] = { ...tl, withPrint: checked };
                    setTestLines(next);
                  }} />
                )}
                {ineligReason && <small style={{ color: '#b91c1c' }}>Ineligible: {ineligReason}</small>}
              </div>;
            })}
            <button type="button" className="catalog-button" onClick={() => {
              const p = catalogue.products[testLines.length % catalogue.products.length];
              if (p && p.variants[0]) setTestLines([...testLines, { productId: p.id, variantId: p.variants[0].id, quantity: 1, withPrint: false }]);
            }}><Plus size={14} />Add test item</button>

            <Amount label="Simulated delivery fee (TZS)" value={testDeliveryFee} onChange={setTestDeliveryFee} />
            <Check label="Simulate as guest shopper" checked={testGuest} onChange={setTestGuest} />

            <dl style={{ margin: 0, padding: 12, background: '#fafafa', borderRadius: 6, border: '1px solid #e5e7eb', display: 'grid', gap: 6, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><dt>Merchandise subtotal</dt><dd>{formatPrice(previewEval.merchandiseSubtotal)}</dd></div>
              {previewEval.personalizationSubtotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><dt>Personalization fees</dt><dd>{formatPrice(previewEval.personalizationSubtotal)}</dd></div>}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><dt>Delivery fee</dt><dd>{formatPrice(previewEval.deliveryFee)}</dd></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: previewEval.merchandiseDiscount > 0 ? '#15803d' : undefined }}>
                <dt>Applied item/order discount</dt><dd>−{formatPrice(previewEval.merchandiseDiscount)}</dd>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: previewEval.deliveryDiscount > 0 ? '#15803d' : undefined }}>
                <dt>Delivery discount</dt><dd>−{formatPrice(previewEval.deliveryDiscount)}</dd>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #d4d4d8', paddingTop: 6, fontWeight: 700 }}>
                <dt>Resulting total</dt><dd>{formatPrice(previewEval.finalTotal)}</dd>
              </div>
            </dl>
            {previewEval.rejected.map((r, i) => (
              <div key={i} className="catalog-feedback catalog-alert" style={{ margin: 0 }}>{r.message}</div>
            ))}
          </div>
        </Section>

        {existing && <Section title="Redemption history" description="Order discount snapshots remain unchanged even if this promotion is edited later.">
          {redemptions.length ? <div className="admin-table-scroll">
            <table className="admin-table catalog-table">
              <thead><tr><th>Order</th><th className="inv-num">Saved</th><th>Status</th></tr></thead>
              <tbody>
                {redemptions.slice(0, 10).map(r => <tr key={r.id}>
                  <td><Link href={`/admin/orders/${r.orderId}`}>#{r.orderReference}</Link></td>
                  <td className="inv-num">{formatPrice(r.totalDiscount)}</td>
                  <td><span className="admin-status" data-tone={r.status === 'active' ? 'success' : 'neutral'}><i aria-hidden="true" />{r.status}</span></td>
                </tr>)}
              </tbody>
            </table>
          </div> : <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>No recorded redemptions yet.</p>}
        </Section>}
      </div>
    </div>
  </div>;
}
