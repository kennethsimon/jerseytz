import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { initialCatalogue } from '../lib/catalogue/model.ts';
import { DEFAULT_LOCATION_ID, initialInventory } from '../lib/inventory/model.ts';
import { initialOrdersState } from '../lib/orders/model.ts';
import { createOrder } from '../lib/orders/operations.ts';
import {
  eatDateTimeToIso,
  evaluateBasketDiscounts,
  initialDiscountsState,
  summarizeDiscounts,
} from '../lib/discounts/model.ts';
import {
  deleteDraftDiscount,
  DiscountError,
  recordOrderDiscountRedemptions,
  saveDiscount,
  voidOrderDiscountRedemptions,
} from '../lib/discounts/operations.ts';
import { localDiscountsRepository } from '../lib/discounts/repository.ts';
import {
  activeFlashSaleIdSet,
  buildCampaignUtmUrl,
  countCampaignAttributedOrders,
  effectiveFlashSaleStatus,
  initialMarketingState,
} from '../lib/marketing/model.ts';
import {
  MarketingError,
  saveCampaign,
  saveFlashSale,
  subscribeNewsletter,
  unsubscribeNewsletter,
} from '../lib/marketing/operations.ts';
import { localMarketingRepository } from '../lib/marketing/repository.ts';
import {
  diagnoseStorefrontIssues,
  findMediaUsages,
  initialStorefrontCmsState,
  resolveActiveAnnouncements,
} from '../lib/storefront/model.ts';
import {
  deleteMediaAsset,
  publishHomepageDraft,
  registerMediaAsset,
  restoreRevisionAsDraft,
  saveAnnouncement,
  saveBanner,
  saveContentPage,
  saveFaqs,
  saveHomepageDraft,
  saveNavigation,
  saveSeoConfig,
  saveSizeGuide,
  StorefrontCmsError,
} from '../lib/storefront/operations.ts';
import { localStorefrontRepository } from '../lib/storefront/repository.ts';

test('discounts engine: percentage, fixed, product/collection scopes, BXGY unit isolation, free delivery, personalization fees, stacking, expiry & snapshots', () => {
  const catalogue = initialCatalogue();
  let state = initialDiscountsState();

  // 1. Percentage & personalization fee exclusion by default
  const lines = [
    { lineId: 'l1', productId: 'argentina', variantId: 'argentina-M', quantity: 1, unitPrice: 65000, personalizationFee: 5000 },
  ];
  const resDefault = evaluateBasketDiscounts({
    catalogue,
    discountsState: state,
    lines,
    codes: ['MATCHDAY10'],
    deliveryFee: 5000,
    nowIso: '2026-11-30T10:00:00.000Z',
  });
  // 10% of 65,000 = 6,500 (5,000 printing fee NOT discounted!)
  assert.equal(resDefault.merchandiseDiscount, 6500);
  assert.equal(resDefault.finalSubtotal, 63500);
  assert.equal(resDefault.finalTotal, 68500);

  // 2. Include personalization fees when explicitly enabled on a product-specific fixed discount
  const fixedProd = saveDiscount(state, {
    name: 'Fixed 10k Off Spain',
    code: 'SPAIN10K',
    method: 'code',
    type: 'fixed-products',
    value: 10000,
    eligibility: {
      productScope: 'products',
      productIds: ['spain'],
      includePersonalizationFees: true,
    },
    startAt: '2026-01-01T00:00:00.000Z',
  });
  state = fixedProd.state;

  // Ineligible item rejected with clear reason
  const ineligEval = evaluateBasketDiscounts({
    catalogue,
    discountsState: state,
    lines,
    codes: ['SPAIN10K'],
  });
  assert.equal(ineligEval.applied.length, 0);
  assert.equal(ineligEval.rejected[0].reasonCode, 'no-eligible-items');

  // 3. Collection-specific discount + minimum purchase requirement
  const colDisc = saveDiscount(state, {
    name: 'Club Collection 15%',
    code: 'CLUBS15',
    method: 'code',
    type: 'percentage-products',
    value: 15,
    eligibility: {
      productScope: 'collections',
      collectionIds: ['clubs'],
      minRequirementType: 'subtotal',
      minSubtotal: 100000,
    },
    startAt: '2026-01-01T00:00:00.000Z',
  });
  state = colDisc.state;

  const clubLow = evaluateBasketDiscounts({
    catalogue,
    discountsState: state,
    lines: [{ lineId: 'c1', productId: 'barcelona', variantId: 'barcelona-M', quantity: 1, unitPrice: 70000, personalizationFee: 0 }],
    codes: ['CLUBS15'],
  });
  assert.equal(clubLow.applied.length, 0);
  assert.equal(clubLow.rejected[0].reasonCode, 'min-subtotal');

  // 4. Buy X, Get Y: prevent counting the same unit as both qualifying and reward
  const bxgySaved = saveDiscount(state, {
    name: 'Buy 2 Get 1 Free',
    code: 'B2G1FREE',
    method: 'code',
    type: 'buy-x-get-y',
    value: 0,
    bxgy: {
      qualifyingScope: 'all',
      qualifyingIds: [],
      qualifyingQuantity: 2,
      rewardScope: 'same',
      rewardIds: [],
      rewardQuantity: 1,
      rewardType: 'free',
      rewardPercent: 100,
      maxApplications: 1,
    },
    startAt: '2026-01-01T00:00:00.000Z',
  });
  state = bxgySaved.state;

  // Only 2 units in bag -> cannot get 1 free because 2 units are consumed as qualifiers!
  const bxgyTwo = evaluateBasketDiscounts({
    catalogue,
    discountsState: state,
    lines: [{ lineId: 'b1', productId: 'argentina', variantId: 'argentina-M', quantity: 2, unitPrice: 65000, personalizationFee: 0 }],
    codes: ['B2G1FREE'],
  });
  assert.equal(bxgyTwo.applied.length, 0);

  // 3 units in bag (2x 70k, 1x 65k) -> 2x 70k qualify, 1x 65k rewarded free!
  const bxgyThree = evaluateBasketDiscounts({
    catalogue,
    discountsState: state,
    lines: [
      { lineId: 'b1', productId: 'barcelona', variantId: 'barcelona-M', quantity: 2, unitPrice: 70000, personalizationFee: 0 },
      { lineId: 'b2', productId: 'argentina', variantId: 'argentina-M', quantity: 1, unitPrice: 65000, personalizationFee: 0 },
    ],
    codes: ['B2G1FREE'],
  });
  assert.equal(bxgyThree.merchandiseDiscount, 65000);

  // 5. Combination rules: MATCHDAY10 (allows deliveryDiscounts: true) + FREEDELIVERY (allows productDiscounts: true) stack!
  const stacked = evaluateBasketDiscounts({
    catalogue,
    discountsState: state,
    lines: [{ lineId: 's1', productId: 'argentina', variantId: 'argentina-M', quantity: 2, unitPrice: 65000, personalizationFee: 0 }],
    codes: ['MATCHDAY10', 'FREEDELIVERY'],
    deliveryFee: 12000,
  });
  assert.equal(stacked.applied.length, 2);
  assert.equal(stacked.merchandiseDiscount, 13000);
  assert.equal(stacked.deliveryDiscount, 12000);
  assert.equal(stacked.finalTotal, 117000);

  // Incompatible combination: MATCHDAY10 + B2G1FREE (productDiscounts: false) rejects second code
  const conflict = evaluateBasketDiscounts({
    catalogue,
    discountsState: state,
    lines: [{ lineId: 's1', productId: 'argentina', variantId: 'argentina-M', quantity: 3, unitPrice: 65000, personalizationFee: 0 }],
    codes: ['MATCHDAY10', 'B2G1FREE'],
  });
  assert.equal(conflict.applied.length, 1);
  assert.equal(conflict.rejected.some(r => r.reasonCode === 'incompatible-combination'), true);

  // 6. Scheduling & expiration in Africa/Dar_es_Salaam (+03:00) + Usage limits + Historical order snapshots
  const limited = saveDiscount(state, {
    name: 'One Shot Promo',
    code: 'ONESHOT',
    method: 'code',
    type: 'fixed-order',
    value: 5000,
    usageLimits: { maxTotalUses: 1, maxUsesPerCustomer: null, onePerCustomer: false },
    startAt: eatDateTimeToIso('2026-11-01', '09:00'),
    endAt: eatDateTimeToIso('2026-11-30', '23:00'),
  });
  state = limited.state;

  // Expired after 23:00 EAT (20:00 UTC)
  const expiredEval = evaluateBasketDiscounts({
    catalogue,
    discountsState: state,
    lines,
    codes: ['ONESHOT'],
    nowIso: '2026-11-30T21:00:00.000Z',
  });
  assert.equal(expiredEval.rejected[0].reasonCode, 'expired');

  // Create order with snapshot, record redemption, verify usage limit reached, then edit discount and verify historical snapshot is unchanged
  const inv = initialInventory(catalogue);
  const validEval = evaluateBasketDiscounts({
    catalogue,
    discountsState: state,
    lines,
    codes: ['ONESHOT'],
    nowIso: '2026-11-15T10:00:00.000Z',
  });
  assert.equal(validEval.merchandiseDiscount, 5000);

  const ordCreated = createOrder(initialOrdersState(), inv, catalogue, {
    source: 'online',
    customer: { firstName: 'Asha', lastName: 'Mwakasege', phone: '0713 111 222', email: '', isGuest: true },
    address: { method: 'Standard delivery', region: 'Dar es Salaam', district: 'Ilala', ward: '', street: 'Samora Ave', building: '', landmark: '', instructions: '', deliveryFee: 5000 },
    items: [{ id: 'i1', productId: 'argentina', variantId: 'argentina-M', locationId: DEFAULT_LOCATION_ID, quantity: 1, priceAdjustment: 0, priceAdjustmentReason: '' }],
    discountTotal: validEval.merchandiseDiscount,
    appliedDiscounts: validEval.applied,
  });

  state = recordOrderDiscountRedemptions(state, {
    orderId: ordCreated.order.id,
    orderReference: ordCreated.order.reference,
    customerContactKey: '0713111222',
    applied: validEval.applied,
  });
  assert.equal(summarizeDiscounts(state).redemptionCount, 1);

  // Cannot delete discount with historical redemptions
  assert.throws(() => deleteDraftDiscount(state, limited.discount.id), DiscountError);

  // Usage limit (1) now blocks second order
  const blockedByLimit = evaluateBasketDiscounts({
    catalogue,
    discountsState: state,
    lines,
    codes: ['ONESHOT'],
    nowIso: '2026-11-15T12:00:00.000Z',
  });
  assert.equal(blockedByLimit.rejected[0].reasonCode, 'usage-limit-reached');

  // Editing the discount to 20,000 TZS does NOT mutate the historical order snapshot (still 5,000 TZS)
  state = saveDiscount(state, {
    id: limited.discount.id,
    name: 'One Shot Promo Edited',
    code: 'ONESHOT',
    method: 'code',
    type: 'fixed-order',
    value: 20000,
    startAt: eatDateTimeToIso('2026-11-01', '09:00'),
  }).state;
  assert.equal(ordCreated.order.appliedDiscounts?.[0].merchandiseDiscount, 5000);

  // Voiding redemption on order cancellation frees the slot cleanly
  state = voidOrderDiscountRedemptions(state, ordCreated.order.id);
  assert.equal(summarizeDiscounts(state).redemptionCount, 0);
});

test('marketing campaigns, flash sale expiration enforcement, and newsletter consent workflow', () => {
  const catalogue = initialCatalogue();
  let mkt = initialMarketingState();
  let disc = initialDiscountsState();

  // 1. Create flash sale + linked flash discount
  const saleRes = saveFlashSale(mkt, {
    name: 'Matchday 2-Hour Flash',
    title: '2-Hour Kit Drop',
    productIds: ['argentina', 'spain'],
    startAt: '2026-11-30T08:00:00.000Z',
    endAt: '2026-11-30T10:00:00.000Z',
    showCountdown: true,
    active: true,
  });
  mkt = saleRes.state;

  const flashDisc = saveDiscount(disc, {
    name: 'Flash 20%',
    code: 'FLASH20',
    method: 'code',
    type: 'percentage-products',
    value: 20,
    flashSaleId: saleRes.flashSale.id,
    startAt: '2026-11-30T08:00:00.000Z',
  });
  disc = flashDisc.state;

  // During active window (09:00 UTC) -> active & discount applies
  assert.equal(effectiveFlashSaleStatus(saleRes.flashSale, '2026-11-30T09:00:00.000Z'), 'active');
  const activeEval = evaluateBasketDiscounts({
    catalogue,
    discountsState: disc,
    lines: [{ lineId: 'l1', productId: 'argentina', variantId: 'argentina-M', quantity: 1, unitPrice: 65000, personalizationFee: 0 }],
    codes: ['FLASH20'],
    activeFlashSaleIds: activeFlashSaleIdSet(mkt, '2026-11-30T09:00:00.000Z'),
    nowIso: '2026-11-30T09:00:00.000Z',
  });
  assert.equal(activeEval.merchandiseDiscount, 13000);

  // After expiration (10:01 UTC) -> expired & discount immediately stops applying!
  assert.equal(effectiveFlashSaleStatus(saleRes.flashSale, '2026-11-30T10:01:00.000Z'), 'expired');
  const expiredEval = evaluateBasketDiscounts({
    catalogue,
    discountsState: disc,
    lines: [{ lineId: 'l1', productId: 'argentina', variantId: 'argentina-M', quantity: 1, unitPrice: 65000, personalizationFee: 0 }],
    codes: ['FLASH20'],
    activeFlashSaleIds: activeFlashSaleIdSet(mkt, '2026-11-30T10:01:00.000Z'),
    nowIso: '2026-11-30T10:01:00.000Z',
  });
  assert.equal(expiredEval.applied.length, 0);
  assert.equal(expiredEval.rejected[0].reasonCode, 'flash-sale-inactive');

  // 2. Campaign + UTM URL builder + real order attribution
  const campRes = saveCampaign(mkt, {
    name: 'Holiday Launch',
    type: 'holiday',
    status: 'active',
    discountId: flashDisc.discount.id,
    startAt: '2026-11-01T00:00:00.000Z',
    destinationUrl: '/shop/club-jerseys',
    utmSource: 'instagram',
    utmMedium: 'story',
    utmCampaign: 'holiday-kits',
  });
  mkt = campRes.state;
  const utm = buildCampaignUtmUrl(campRes.campaign, 'https://jerseytz.example');
  assert.equal(utm, 'https://jerseytz.example/shop/club-jerseys?utm_source=instagram&utm_medium=story&utm_campaign=holiday-kits');
  assert.equal(countCampaignAttributedOrders(campRes.campaign, []), 0);

  // 3. Newsletter consent enforcement, duplicate handling & unsubscribe log
  assert.throws(() => subscribeNewsletter(mkt, {
    email: 'fan@example.tz',
    explicitConsent: false,
    source: 'homepage-newsletter',
  }), MarketingError);

  const sub1 = subscribeNewsletter(mkt, {
    email: 'Fan@Example.tz',
    explicitConsent: true,
    source: 'homepage-newsletter',
  });
  mkt = sub1.state;
  assert.equal(sub1.alreadySubscribed, false);
  assert.equal(sub1.subscriber.email, 'fan@example.tz');

  const subDup = subscribeNewsletter(mkt, {
    email: 'fan@example.tz',
    explicitConsent: true,
    source: 'homepage-newsletter',
  });
  assert.equal(subDup.alreadySubscribed, true);

  const unsub = unsubscribeNewsletter(mkt, sub1.subscriber.id, 'User clicked unsubscribe');
  mkt = unsub.state;
  assert.equal(unsub.subscriber.status, 'unsubscribed');
  assert.equal(unsub.subscriber.events.length, 2);
});

test('storefront CMS: draft vs published homepage, banners, announcement expiry, media dependency guard, pages/redirects, navigation validation & revisions', () => {
  const catalogue = initialCatalogue();
  const marketing = initialMarketingState();
  let cms = initialStorefrontCmsState();

  // 1. Save homepage draft (reorder + edit hero + hide note) -> verify published storefront remains unchanged!
  const modifiedDraft = structuredClone(cms.homepageDraft.sections);
  if (modifiedDraft[0].type === 'hero') modifiedDraft[0].headline = 'Draft Headline For Review';
  modifiedDraft[1].visible = false;
  const [first, second, ...rest] = modifiedDraft;
  const reordered = [second, first, ...rest];

  cms = saveHomepageDraft(cms, reordered, catalogue);
  assert.equal(cms.homepageDraft.hasUnpublishedChanges, true);
  // Published homepage still has original "Own the Glory." at index 0!
  assert.equal(cms.homepagePublished.sections[0].type, 'hero');
  if (cms.homepagePublished.sections[0].type === 'hero') {
    assert.equal(cms.homepagePublished.sections[0].headline, 'Own the Glory.');
  }

  // 2. Publish homepage draft -> creates revision & updates published state
  const pub = publishHomepageDraft(cms, catalogue, 'Updated hero and reordered note');
  cms = pub.state;
  assert.equal(cms.homepageDraft.hasUnpublishedChanges, false);
  assert.equal(cms.homepagePublished.revisionReference, pub.revision.reference);
  assert.equal(cms.homepagePublished.sections[1].type === 'hero' && cms.homepagePublished.sections[1].headline, 'Draft Headline For Review');

  // 3. Restore previous initial revision ('REV-1001') as draft -> published stays unchanged!
  const restored = restoreRevisionAsDraft(cms, 'REV-1001');
  cms = restored.state;
  assert.equal(cms.homepageDraft.hasUnpublishedChanges, true);
  assert.equal(cms.homepageDraft.sections[0].type === 'hero' && cms.homepageDraft.sections[0].headline, 'Own the Glory.');
  assert.equal(cms.homepagePublished.sections[1].type === 'hero' && cms.homepagePublished.sections[1].headline, 'Draft Headline For Review');

  // 4. Media upload registration + dependency protection when referenced by a banner
  const mediaReg = registerMediaAsset(cms, {
    key: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890.webp',
    filename: 'custom-banner.webp',
    mimeType: 'image/webp',
    bytes: 42000,
    width: 1600,
    height: 900,
    alt: 'Supporters celebrating in Dar es Salaam',
    category: 'banners',
  });
  cms = mediaReg.state;

  const bannerSaved = saveBanner(cms, {
    name: 'Dar Supporters Promo',
    type: 'promotional',
    desktopImage: mediaReg.asset.key,
    alt: 'Supporters celebrating in Dar es Salaam',
    headline: 'Matchday Ready',
    buttonLabel: 'Shop Kits',
    buttonHref: '/shop',
    status: 'published',
  });
  cms = bannerSaved.state;

  assert.equal(findMediaUsages(mediaReg.asset.key, catalogue, cms).length, 1);
  // Deleting referenced media asset is blocked!
  assert.throws(() => deleteMediaAsset(cms, catalogue, mediaReg.asset.id), StorefrontCmsError);

  // Replace banner image -> asset becomes unreferenced and can be deleted cleanly
  cms = saveBanner(cms, {
    id: bannerSaved.banner.id,
    name: 'Dar Supporters Promo',
    type: 'promotional',
    desktopImage: '/images/campaign/promo.webp',
    alt: 'Studio jersey showcase',
    status: 'published',
  }).state;
  cms = deleteMediaAsset(cms, catalogue, mediaReg.asset.id);

  // 5. Scheduled announcement & automatic expiration
  cms = saveAnnouncement(cms, {
    name: 'Weekend Notice',
    message: 'New national team kits in stock',
    treatment: 'dark',
    priority: 20,
    active: true,
    startAt: '2026-11-30T08:00:00.000Z',
    endAt: '2026-11-30T18:00:00.000Z',
  }).state;
  assert.equal(resolveActiveAnnouncements(cms, '2026-11-30T12:00:00.000Z').length, 1);
  assert.equal(resolveActiveAnnouncements(cms, '2026-11-30T19:00:00.000Z').length, 0);

  // 6. Informational pages: block reserved routes, publish custom page, rename slug -> creates redirect
  assert.throws(() => saveContentPage(cms, {
    slug: 'checkout',
    title: 'Fake Checkout',
    blocks: [],
  }), StorefrontCmsError);

  const customPage = saveContentPage(cms, {
    slug: 'jersey-care',
    title: 'Jersey Care Guide',
    shortDescription: 'How to wash printed shirts.',
    blocks: [
      { id: 'h1', type: 'heading', sectionId: 'washing', text: 'Washing <script>alert(1)</script> instructions' },
      { id: 'p1', type: 'paragraph', text: 'Wash cold inside out.' },
    ],
    publishNow: true,
  });
  cms = customPage.state;
  // Script tag stripped by sanitizer
  assert.equal(customPage.page.blocks[0].type === 'heading' && customPage.page.blocks[0].text.includes('<script>'), false);

  const renamedPage = saveContentPage(cms, {
    id: customPage.page.id,
    slug: 'shirt-care-guide',
    title: 'Shirt Care Guide',
    blocks: customPage.page.blocks,
    publishNow: true,
  });
  cms = renamedPage.state;
  assert.equal(cms.redirects[0].fromSlug, 'jersey-care');
  assert.equal(cms.redirects[0].toSlug, 'shirt-care-guide');

  // 7. FAQ & Verified Size Guide + Navigation validation (reject javascript: and circular parents) + SEO
  cms = saveFaqs(cms, cms.faqs);
  cms = saveSizeGuide(cms, {
    brand: 'adidas',
    audience: 'adult',
    edition: 'Stadium Home',
    unit: 'cm',
    source: 'https://www.adidas.com/us/help/size_charts',
    fitGuidance: 'True to size',
    visible: true,
    rows: [{ size: 'M', chest: '95–102', waist: '83–90', length: '72' }],
  }).state;

  const badSchemeNav = structuredClone(cms.navigationDraft);
  badSchemeNav.headerMain[0].itemType = 'external';
  badSchemeNav.headerMain[0].href = 'javascript:alert(1)';
  assert.throws(() => saveNavigation(cms, badSchemeNav, true), StorefrontCmsError);

  const circularNav = structuredClone(cms.navigationDraft);
  circularNav.headerMain[0].parentId = circularNav.headerMain[1].id;
  circularNav.headerMain[1].parentId = circularNav.headerMain[0].id;
  assert.throws(() => saveNavigation(cms, circularNav, true), StorefrontCmsError);

  cms = saveSeoConfig(cms, {
    ...cms.seo,
    defaultTitle: 'JerseyTZ | Official & Retro Football Kits',
  });
  assert.equal(diagnoseStorefrontIssues(cms, catalogue, marketing, '2026-11-30T12:00:00.000Z').length, 0);
});

test('local discounts, marketing & storefront CMS repositories persist across refresh and enforce revision locks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jerseytz-phase117-'));
  try {
    const discRepo = localDiscountsRepository(dir);
    const mktRepo = localMarketingRepository(dir);
    const cmsRepo = localStorefrontRepository(dir);

    const dSaved = await discRepo.mutate(0, s => ({
      state: saveDiscount(s, { name: 'Persisted 5%', code: 'SAVE5', method: 'code', type: 'percentage-order', value: 5, startAt: '2026-01-01T00:00:00.000Z' }).state,
    }));
    assert.equal(dSaved.discounts.revision, 1);
    await assert.rejects(() => discRepo.mutate(0, s => ({ state: s })), err => err instanceof DiscountError && err.status === 409);

    const mSaved = await mktRepo.mutate(0, s => ({
      state: subscribeNewsletter(s, { email: 'persist@example.tz', explicitConsent: true, source: 'homepage-newsletter' }).state,
    }));
    assert.equal(mSaved.marketing.revision, 1);
    await assert.rejects(() => mktRepo.mutate(0, s => ({ state: s })), err => err instanceof MarketingError && err.status === 409);

    const cSaved = await cmsRepo.mutate(0, s => ({
      state: saveAnnouncement(s, { name: 'Persisted Bar', message: 'Karibu JerseyTZ', active: true }).state,
    }));
    assert.equal(cSaved.storefront.revision, 1);
    await assert.rejects(() => cmsRepo.mutate(0, s => ({ state: s })), err => err instanceof StorefrontCmsError && err.status === 409);

    assert.equal((await cmsRepo.read()).announcements.length, 1);
    assert.equal((await mktRepo.read()).subscribers.length, 1);
    assert.ok((await discRepo.read()).discounts.some(d => d.code === 'SAVE5'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
