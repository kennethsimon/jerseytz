import type { Catalogue } from '../catalogue/model.ts';
import { collectionProducts } from '../catalogue/model.ts';

export const STORE_TIMEZONE = 'Africa/Dar_es_Salaam';
export const EAT_OFFSET = '+03:00';

export const discountTypes = [
  ['percentage-products', 'Percentage off products'],
  ['fixed-products', 'Fixed amount off products'],
  ['percentage-order', 'Percentage off orders'],
  ['fixed-order', 'Fixed amount off orders'],
  ['buy-x-get-y', 'Buy X, get Y'],
  ['free-delivery', 'Free delivery'],
] as const;
export type DiscountType = (typeof discountTypes)[number][0];

export const discountMethods = [
  ['code', 'Discount code'],
  ['automatic', 'Automatic promotion'],
] as const;
export type DiscountMethod = (typeof discountMethods)[number][0];

export const discountRecordStatuses = [
  ['draft', 'Draft'],
  ['active', 'Active'],
  ['disabled', 'Disabled'],
  ['archived', 'Archived'],
] as const;
export type DiscountRecordStatus = (typeof discountRecordStatuses)[number][0];

export type EffectiveDiscountStatus =
  'draft' | 'active' | 'scheduled' | 'expired' | 'disabled' | 'archived';

export const productEligibilityScopes = [
  ['all', 'All eligible products'],
  ['products', 'Selected products'],
  ['variants', 'Selected variants'],
  ['collections', 'Selected collections'],
  ['teams', 'Selected teams'],
  ['brands', 'Selected brands'],
  ['categories', 'Selected categories'],
] as const;
export type ProductEligibilityScope = (typeof productEligibilityScopes)[number][0];

export const customerEligibilityScopes = [
  ['all', 'All customers (including guests)'],
  ['customers', 'Selected customers'],
  ['segments', 'Selected customer segments'],
  ['first-time', 'First-time customers'],
  ['returning', 'Returning customers'],
] as const;
export type CustomerEligibilityScope = (typeof customerEligibilityScopes)[number][0];

export type BuyXGetYConfig = {
  qualifyingScope: 'all' | 'products' | 'collections';
  qualifyingIds: string[];
  qualifyingQuantity: number;
  rewardScope: 'same' | 'products' | 'collections';
  rewardIds: string[];
  rewardQuantity: number;
  rewardType: 'free' | 'percentage';
  rewardPercent: number;
  maxApplications: number | null;
};

export type DiscountEligibility = {
  productScope: ProductEligibilityScope;
  productIds: string[];
  variantIds: string[];
  collectionIds: string[];
  teamIds: string[];
  brandIds: string[];
  categories: string[];
  includePersonalizationFees: boolean;
  minRequirementType: 'none' | 'subtotal' | 'quantity';
  minSubtotal: number | null;
  minQuantity: number | null;
  customerScope: CustomerEligibilityScope;
  customerIds: string[];
  segmentIds: string[];
  allowGuests: boolean;
};

export type DiscountUsageLimits = {
  maxTotalUses: number | null;
  maxUsesPerCustomer: number | null;
  onePerCustomer: boolean;
};

export type DiscountCombinations = {
  productDiscounts: boolean;
  orderDiscounts: boolean;
  deliveryDiscounts: boolean;
};

export type Discount = {
  id: string;
  name: string;
  title: string;
  code: string;
  description: string;
  method: DiscountMethod;
  type: DiscountType;
  value: number;
  maxDeliveryFeeCovered: number | null;
  bxgy: BuyXGetYConfig;
  eligibility: DiscountEligibility;
  usageLimits: DiscountUsageLimits;
  combinations: DiscountCombinations;
  status: DiscountRecordStatus;
  startAt: string;
  endAt: string | null;
  campaignId: string;
  flashSaleId: string;
  createdAt: string;
  updatedAt: string;
};

export type DiscountRedemption = {
  id: string;
  discountId: string;
  discountCode: string;
  discountTitle: string;
  orderId: string;
  orderReference: string;
  customerId?: string;
  customerContactKey: string;
  merchandiseDiscount: number;
  deliveryDiscount: number;
  totalDiscount: number;
  status: 'active' | 'voided';
  voidReason?: string;
  createdAt: string;
  updatedAt: string;
};

export type AppliedOrderDiscountSnapshot = {
  discountId: string;
  code: string;
  title: string;
  method: DiscountMethod;
  type: DiscountType;
  merchandiseDiscount: number;
  deliveryDiscount: number;
  eligibleLineIds: string[];
  summary: string;
};

export type DiscountsState = {
  revision: number;
  sequence: number;
  discounts: Discount[];
  redemptions: DiscountRedemption[];
  processedKeys: string[];
};

export function normalizeDiscountCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '');
}

/** Converts a local Africa/Dar_es_Salaam date + time (YYYY-MM-DD, HH:mm) to an ISO timestamp, or preserves existing ISO strings. */
export function eatDateTimeToIso(date: string, time = '00:00'): string {
  const trimmed = date.trim();
  if (!trimmed) return '';
  if (trimmed.includes('T')) return new Date(trimmed).toISOString();
  const hhmm = /^\d{2}:\d{2}$/.test(time.trim()) ? time.trim() : '00:00';
  const parsed = new Date(`${trimmed}T${hhmm}:00${EAT_OFFSET}`);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

export function isoToEatParts(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: '', time: '' };
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return { date: '', time: '' };
  // Africa/Dar_es_Salaam is UTC+3 year-round (no DST)
  const eat = new Date(ms + 3 * 3600_000);
  return {
    date: eat.toISOString().slice(0, 10),
    time: eat.toISOString().slice(11, 16),
  };
}

export function effectiveDiscountStatus(
  discount: Discount,
  nowIso = new Date().toISOString(),
): EffectiveDiscountStatus {
  if (discount.status === 'draft') return 'draft';
  if (discount.status === 'disabled') return 'disabled';
  if (discount.status === 'archived') return 'archived';
  const now = Date.parse(nowIso);
  const start = Date.parse(discount.startAt);
  const end = discount.endAt ? Date.parse(discount.endAt) : null;
  if (!Number.isNaN(start) && now < start) return 'scheduled';
  if (end !== null && !Number.isNaN(end) && now >= end) return 'expired';
  return 'active';
}

export function defaultBuyXGetY(): BuyXGetYConfig {
  return {
    qualifyingScope: 'all',
    qualifyingIds: [],
    qualifyingQuantity: 2,
    rewardScope: 'same',
    rewardIds: [],
    rewardQuantity: 1,
    rewardType: 'free',
    rewardPercent: 100,
    maxApplications: 1,
  };
}

export function defaultEligibility(): DiscountEligibility {
  return {
    productScope: 'all',
    productIds: [],
    variantIds: [],
    collectionIds: [],
    teamIds: [],
    brandIds: [],
    categories: [],
    includePersonalizationFees: false,
    minRequirementType: 'none',
    minSubtotal: null,
    minQuantity: null,
    customerScope: 'all',
    customerIds: [],
    segmentIds: [],
    allowGuests: true,
  };
}

export function initialDiscountsState(): DiscountsState {
  const now = '2026-11-30T00:00:00.000Z';
  return {
    revision: 0,
    sequence: 1005,
    discounts: [
      {
        id: 'disc-matchday10',
        name: 'Matchday 10% Off Jerseys',
        title: '10% Matchday Jersey Offer',
        code: 'MATCHDAY10',
        description:
          '10% off eligible football jerseys on orders of TZS 60,000 or more (excludes personalization printing fees).',
        method: 'code',
        type: 'percentage-products',
        value: 10,
        maxDeliveryFeeCovered: null,
        bxgy: defaultBuyXGetY(),
        eligibility: {
          ...defaultEligibility(),
          minRequirementType: 'subtotal',
          minSubtotal: 60000,
        },
        usageLimits: { maxTotalUses: null, maxUsesPerCustomer: null, onePerCustomer: false },
        combinations: { productDiscounts: false, orderDiscounts: false, deliveryDiscounts: true },
        status: 'active',
        startAt: '2026-01-01T00:00:00.000Z',
        endAt: null,
        campaignId: 'camp-season-kickoff',
        flashSaleId: '',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'disc-freedel-dar',
        name: 'Free Delivery Code',
        title: 'Free Standard Delivery',
        code: 'FREEDELIVERY',
        description: 'Covers delivery fees up to TZS 15,000 on orders of at least 2 jerseys.',
        method: 'code',
        type: 'free-delivery',
        value: 0,
        maxDeliveryFeeCovered: 15000,
        bxgy: defaultBuyXGetY(),
        eligibility: {
          ...defaultEligibility(),
          minRequirementType: 'quantity',
          minQuantity: 2,
        },
        usageLimits: { maxTotalUses: null, maxUsesPerCustomer: null, onePerCustomer: false },
        combinations: { productDiscounts: true, orderDiscounts: true, deliveryDiscounts: false },
        status: 'active',
        startAt: '2026-01-01T00:00:00.000Z',
        endAt: null,
        campaignId: '',
        flashSaleId: '',
        createdAt: now,
        updatedAt: now,
      },
    ],
    redemptions: [],
    processedKeys: [],
  };
}

export type EvaluableBasketLine = {
  lineId: string;
  productId: string;
  variantId: string;
  quantity: number;
  unitPrice: number;
  personalizationFee: number;
};

export type EvaluableCustomerContext = {
  isAuthenticated: boolean;
  customerId?: string;
  segmentIds?: string[];
  completedOrderCount?: number;
};

export type RejectedDiscountFeedback = {
  discountId?: string;
  code?: string;
  title?: string;
  reasonCode:
    | 'invalid-code'
    | 'disabled'
    | 'not-started'
    | 'expired'
    | 'flash-sale-inactive'
    | 'usage-limit-reached'
    | 'customer-usage-limit'
    | 'guest-ineligible'
    | 'customer-ineligible'
    | 'min-subtotal'
    | 'min-quantity'
    | 'no-eligible-items'
    | 'delivery-required'
    | 'incompatible-combination';
  message: string;
};

export type BasketDiscountEvaluation = {
  merchandiseSubtotal: number;
  personalizationSubtotal: number;
  rawSubtotal: number;
  deliveryFee: number;
  merchandiseDiscount: number;
  deliveryDiscount: number;
  totalDiscount: number;
  finalSubtotal: number;
  finalDeliveryFee: number;
  finalTotal: number;
  applied: AppliedOrderDiscountSnapshot[];
  rejected: RejectedDiscountFeedback[];
  ineligibleLineReasons: Record<string, string>;
};

function productMatchesScope(
  catalogue: Catalogue,
  line: EvaluableBasketLine,
  scope: ProductEligibilityScope,
  elig: DiscountEligibility,
): { matched: boolean; reason?: string } {
  const product = catalogue.products.find(p => p.id === line.productId);
  if (!product) return { matched: false, reason: 'Product not found in catalogue.' };
  switch (scope) {
    case 'all':
      return { matched: true };
    case 'products':
      return elig.productIds.includes(product.id)
        ? { matched: true }
        : { matched: false, reason: 'Product is not included in this promotion.' };
    case 'variants':
      return elig.variantIds.includes(line.variantId)
        ? { matched: true }
        : { matched: false, reason: 'Selected size/variant is excluded from this promotion.' };
    case 'collections': {
      const inCol = catalogue.collections
        .filter(c => elig.collectionIds.includes(c.id))
        .some(c => collectionProducts(c, catalogue).some(p => p.id === product.id));
      return inCol
        ? { matched: true }
        : { matched: false, reason: 'Product is not in an eligible collection.' };
    }
    case 'teams':
      return elig.teamIds.includes(product.teamId)
        ? { matched: true }
        : { matched: false, reason: 'Team is not included in this promotion.' };
    case 'brands':
      return elig.brandIds.includes(product.brandId)
        ? { matched: true }
        : { matched: false, reason: 'Brand is not included in this promotion.' };
    case 'categories':
      return elig.categories.includes(product.category)
        ? { matched: true }
        : { matched: false, reason: 'Category is not included in this promotion.' };
  }
}

function lineMatchesBxgyGroup(
  catalogue: Catalogue,
  line: EvaluableBasketLine,
  scope: 'all' | 'products' | 'collections',
  ids: string[],
): boolean {
  if (scope === 'all') return true;
  if (scope === 'products') return ids.includes(line.productId);
  const product = catalogue.products.find(p => p.id === line.productId);
  if (!product) return false;
  return catalogue.collections
    .filter(c => ids.includes(c.id))
    .some(c => collectionProducts(c, catalogue).some(p => p.id === product.id));
}

function discountClass(type: DiscountType): 'product' | 'order' | 'delivery' {
  if (type === 'free-delivery') return 'delivery';
  if (type === 'percentage-order' || type === 'fixed-order') return 'order';
  return 'product';
}

function canCombine(a: Discount, b: Discount): boolean {
  const ca = discountClass(a.type);
  const cb = discountClass(b.type);
  const aAllowsB =
    cb === 'product'
      ? a.combinations.productDiscounts
      : cb === 'order'
        ? a.combinations.orderDiscounts
        : a.combinations.deliveryDiscounts;
  const bAllowsA =
    ca === 'product'
      ? b.combinations.productDiscounts
      : ca === 'order'
        ? b.combinations.orderDiscounts
        : b.combinations.deliveryDiscounts;
  return aAllowsB && bAllowsA;
}

/**
 * Centralized deterministic JerseyTZ discount & promotion calculation engine.
 *
 * Calculation sequence & integer TZS rounding rules:
 * 1. Compute base merchandise subtotal and personalization subtotal separately.
 *    By default (`includePersonalizationFees: false`), discounts apply only to jersey merchandise unit prices.
 * 2. Validate candidate automatic promotions + entered discount codes against schedule (`Africa/Dar_es_Salaam`),
 *    flash-sale window, total & verified-customer usage limits, customer segment/first-time rules, and minimum requirements.
 * 3. Evaluate product-level / Buy-X-Get-Y discounts first (`Math.floor` integer TZS rounding, capped at eligible line value).
 *    In Buy-X-Get-Y, each unit in the basket is expanded into individual unit slots; qualifying units are consumed first
 *    (highest-priced qualifying units) and distinct remaining units receive the reward (lowest-priced eligible reward units),
 *    guaranteeing the same unit is never counted as both a qualifying unit and a reward unit.
 * 4. Evaluate compatible order-level discounts against remaining post-product-discount subtotal (`Math.floor`, capped at remaining).
 * 5. Evaluate compatible `free-delivery` discounts against the quoted delivery fee (capped at `maxDeliveryFeeCovered` if set).
 * 6. Conflicting promotions are resolved deterministically (entered code takes priority when beneficial or explicit; incompatible
 *    secondary promotions report `incompatible-combination`). Totals are guaranteed non-negative integers.
 */
export function evaluateBasketDiscounts(input: {
  catalogue: Catalogue;
  discountsState: DiscountsState;
  lines: readonly EvaluableBasketLine[];
  codes?: readonly string[];
  deliveryFee?: number;
  customer?: EvaluableCustomerContext;
  activeFlashSaleIds?: ReadonlySet<string>;
  nowIso?: string;
}): BasketDiscountEvaluation {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const deliveryFee = Math.max(0, Math.floor(input.deliveryFee ?? 0));
  let merchandiseSubtotal = 0;
  let personalizationSubtotal = 0;
  let totalQuantity = 0;

  for (const l of input.lines) {
    merchandiseSubtotal += l.unitPrice * l.quantity;
    personalizationSubtotal += l.personalizationFee * l.quantity;
    totalQuantity += l.quantity;
  }
  const rawSubtotal = merchandiseSubtotal + personalizationSubtotal;

  if (!input.lines.length) {
    return {
      merchandiseSubtotal: 0,
      personalizationSubtotal: 0,
      rawSubtotal: 0,
      deliveryFee,
      merchandiseDiscount: 0,
      deliveryDiscount: 0,
      totalDiscount: 0,
      finalSubtotal: 0,
      finalDeliveryFee: deliveryFee,
      finalTotal: deliveryFee,
      applied: [],
      rejected: [],
      ineligibleLineReasons: {},
    };
  }

  const rejected: RejectedDiscountFeedback[] = [];
  const ineligibleLineReasons: Record<string, string> = {};
  const normalizedCodes = [
    ...new Set((input.codes ?? []).map(normalizeDiscountCode).filter(Boolean)),
  ];

  const candidates: Discount[] = [];
  // 1. Match entered codes
  for (const code of normalizedCodes) {
    const found = input.discountsState.discounts.find(
      d => d.method === 'code' && normalizeDiscountCode(d.code) === code && d.status !== 'archived',
    );
    if (!found) {
      rejected.push({
        code,
        reasonCode: 'invalid-code',
        message: `Discount code "${code}" was not recognized.`,
      });
      continue;
    }
    candidates.push(found);
  }
  // 2. Gather automatic promotions
  for (const d of input.discountsState.discounts) {
    if (d.method === 'automatic' && d.status === 'active' && !candidates.some(c => c.id === d.id)) {
      candidates.push(d);
    }
  }

  const activeRedemptions = input.discountsState.redemptions.filter(r => r.status === 'active');
  const customer = input.customer ?? { isAuthenticated: false };

  type QualifiedCandidate = {
    discount: Discount;
    merchandiseAmount: number;
    deliveryAmount: number;
    eligibleLineIds: string[];
  };
  const qualified: QualifiedCandidate[] = [];

  for (const discount of candidates) {
    const isEntered = discount.method === 'code';
    const effStatus = effectiveDiscountStatus(discount, nowIso);

    if (effStatus === 'disabled' || effStatus === 'draft' || effStatus === 'archived') {
      if (isEntered)
        rejected.push({
          discountId: discount.id,
          code: discount.code,
          title: discount.title,
          reasonCode: 'disabled',
          message: `Code "${discount.code}" is not currently active.`,
        });
      continue;
    }
    if (effStatus === 'scheduled') {
      if (isEntered) {
        const startParts = isoToEatParts(discount.startAt);
        rejected.push({
          discountId: discount.id,
          code: discount.code,
          title: discount.title,
          reasonCode: 'not-started',
          message: `Code "${discount.code}" starts on ${startParts.date} at ${startParts.time} (${STORE_TIMEZONE}).`,
        });
      }
      continue;
    }
    if (effStatus === 'expired') {
      if (isEntered)
        rejected.push({
          discountId: discount.id,
          code: discount.code,
          title: discount.title,
          reasonCode: 'expired',
          message: `Code "${discount.code}" has expired.`,
        });
      continue;
    }

    if (
      discount.flashSaleId &&
      input.activeFlashSaleIds &&
      !input.activeFlashSaleIds.has(discount.flashSaleId)
    ) {
      if (isEntered)
        rejected.push({
          discountId: discount.id,
          code: discount.code,
          title: discount.title,
          reasonCode: 'flash-sale-inactive',
          message: `Flash sale for "${discount.code}" has ended or has not started.`,
        });
      continue;
    }

    // Usage limits
    const usedTotal = activeRedemptions.filter(r => r.discountId === discount.id).length;
    if (
      discount.usageLimits.maxTotalUses !== null &&
      usedTotal >= discount.usageLimits.maxTotalUses
    ) {
      if (isEntered)
        rejected.push({
          discountId: discount.id,
          code: discount.code,
          title: discount.title,
          reasonCode: 'usage-limit-reached',
          message: `Code "${discount.code}" has reached its maximum redemption limit.`,
        });
      continue;
    }

    const perCustomerLimit = discount.usageLimits.onePerCustomer
      ? 1
      : discount.usageLimits.maxUsesPerCustomer;
    if (perCustomerLimit !== null) {
      if (!customer.isAuthenticated || !customer.customerId) {
        if (!discount.eligibility.allowGuests) {
          if (isEntered)
            rejected.push({
              discountId: discount.id,
              code: discount.code,
              title: discount.title,
              reasonCode: 'guest-ineligible',
              message: `Sign in to your account to use "${discount.code}".`,
            });
          continue;
        }
      } else {
        const usedByCustomer = activeRedemptions.filter(
          r => r.discountId === discount.id && r.customerId === customer.customerId,
        ).length;
        if (usedByCustomer >= perCustomerLimit) {
          if (isEntered)
            rejected.push({
              discountId: discount.id,
              code: discount.code,
              title: discount.title,
              reasonCode: 'customer-usage-limit',
              message: `You have already used "${discount.code}" the maximum number of times.`,
            });
          continue;
        }
      }
    }

    // Customer eligibility
    const cScope = discount.eligibility.customerScope;
    if (cScope !== 'all') {
      if (!customer.isAuthenticated) {
        if (isEntered)
          rejected.push({
            discountId: discount.id,
            code: discount.code,
            title: discount.title,
            reasonCode: 'guest-ineligible',
            message: `Sign in to verify eligibility for "${discount.code || discount.title}".`,
          });
        continue;
      }
      let eligibleCustomer = true;
      if (cScope === 'customers')
        eligibleCustomer =
          !!customer.customerId && discount.eligibility.customerIds.includes(customer.customerId);
      else if (cScope === 'segments')
        eligibleCustomer = (customer.segmentIds ?? []).some(s =>
          discount.eligibility.segmentIds.includes(s),
        );
      else if (cScope === 'first-time')
        eligibleCustomer = (customer.completedOrderCount ?? 0) === 0;
      else if (cScope === 'returning') eligibleCustomer = (customer.completedOrderCount ?? 0) > 0;
      if (!eligibleCustomer) {
        if (isEntered)
          rejected.push({
            discountId: discount.id,
            code: discount.code,
            title: discount.title,
            reasonCode: 'customer-ineligible',
            message: `Your account is not eligible for "${discount.code || discount.title}".`,
          });
        continue;
      }
    } else if (!customer.isAuthenticated && !discount.eligibility.allowGuests) {
      if (isEntered)
        rejected.push({
          discountId: discount.id,
          code: discount.code,
          title: discount.title,
          reasonCode: 'guest-ineligible',
          message: `Guest checkout is not eligible for "${discount.code || discount.title}".`,
        });
      continue;
    }

    // Determine eligible lines
    const matchingLines: EvaluableBasketLine[] = [];
    for (const line of input.lines) {
      const check = productMatchesScope(
        input.catalogue,
        line,
        discount.eligibility.productScope,
        discount.eligibility,
      );
      if (check.matched) matchingLines.push(line);
      else if (isEntered && check.reason && !ineligibleLineReasons[line.lineId]) {
        ineligibleLineReasons[line.lineId] = check.reason;
      }
    }

    const lineUnitBase = (l: EvaluableBasketLine) =>
      l.unitPrice + (discount.eligibility.includePersonalizationFees ? l.personalizationFee : 0);

    const scopedSubtotal =
      discount.type === 'percentage-products' || discount.type === 'fixed-products'
        ? matchingLines.reduce((s, l) => s + lineUnitBase(l) * l.quantity, 0)
        : merchandiseSubtotal +
          (discount.eligibility.includePersonalizationFees ? personalizationSubtotal : 0);
    const scopedQty =
      discount.type === 'percentage-products' || discount.type === 'fixed-products'
        ? matchingLines.reduce((s, l) => s + l.quantity, 0)
        : totalQuantity;

    if (
      discount.eligibility.minRequirementType === 'subtotal' &&
      discount.eligibility.minSubtotal !== null &&
      scopedSubtotal < discount.eligibility.minSubtotal
    ) {
      if (isEntered) {
        rejected.push({
          discountId: discount.id,
          code: discount.code,
          title: discount.title,
          reasonCode: 'min-subtotal',
          message: `Add TZS ${(discount.eligibility.minSubtotal - scopedSubtotal).toLocaleString('en-TZ')} more of eligible jerseys to use "${discount.code}".`,
        });
      }
      continue;
    }
    if (
      discount.eligibility.minRequirementType === 'quantity' &&
      discount.eligibility.minQuantity !== null &&
      scopedQty < discount.eligibility.minQuantity
    ) {
      if (isEntered) {
        rejected.push({
          discountId: discount.id,
          code: discount.code,
          title: discount.title,
          reasonCode: 'min-quantity',
          message: `"${discount.code}" requires at least ${discount.eligibility.minQuantity} eligible items (${scopedQty} in bag).`,
        });
      }
      continue;
    }

    // Calculate candidate savings
    let merchandiseAmount = 0;
    let deliveryAmount = 0;
    let eligibleLineIds: string[] = [];

    if (discount.type === 'percentage-products') {
      if (!matchingLines.length) {
        if (isEntered)
          rejected.push({
            discountId: discount.id,
            code: discount.code,
            title: discount.title,
            reasonCode: 'no-eligible-items',
            message: `No jerseys in your bag qualify for "${discount.code}".`,
          });
        continue;
      }
      for (const l of matchingLines) {
        const lineSub = lineUnitBase(l) * l.quantity;
        merchandiseAmount += Math.min(lineSub, Math.floor((lineSub * discount.value) / 100));
        eligibleLineIds.push(l.lineId);
      }
    } else if (discount.type === 'fixed-products') {
      if (!matchingLines.length) {
        if (isEntered)
          rejected.push({
            discountId: discount.id,
            code: discount.code,
            title: discount.title,
            reasonCode: 'no-eligible-items',
            message: `No jerseys in your bag qualify for "${discount.code}".`,
          });
        continue;
      }
      for (const l of matchingLines) {
        const perUnit = Math.min(lineUnitBase(l), discount.value);
        merchandiseAmount += perUnit * l.quantity;
        eligibleLineIds.push(l.lineId);
      }
    } else if (discount.type === 'buy-x-get-y') {
      // Expand units into distinct slots so a unit is NEVER both qualifier and reward
      type UnitSlot = {
        slotId: string;
        lineId: string;
        unitValue: number;
        isQualifying: boolean;
        isReward: boolean;
      };
      const slots: UnitSlot[] = [];
      input.lines.forEach(line => {
        const isQual = lineMatchesBxgyGroup(
          input.catalogue,
          line,
          discount.bxgy.qualifyingScope,
          discount.bxgy.qualifyingIds,
        );
        const isRew =
          discount.bxgy.rewardScope === 'same'
            ? isQual
            : lineMatchesBxgyGroup(
                input.catalogue,
                line,
                discount.bxgy.rewardScope,
                discount.bxgy.rewardIds,
              );
        const val = lineUnitBase(line);
        for (let u = 0; u < line.quantity; u++) {
          slots.push({
            slotId: `${line.lineId}#${u}`,
            lineId: line.lineId,
            unitValue: val,
            isQualifying: isQual,
            isReward: isRew,
          });
        }
      });

      const usedSlots = new Set<string>();
      const maxBundles = discount.bxgy.maxApplications ?? 100;
      let bundlesApplied = 0;
      const rewardedLines = new Set<string>();

      while (bundlesApplied < maxBundles) {
        // Pick qualifying units first (highest value first so cheaper eligible items remain available as rewards)
        const availQual = slots
          .filter(s => !usedSlots.has(s.slotId) && s.isQualifying)
          .sort((a, b) => b.unitValue - a.unitValue);
        if (availQual.length < discount.bxgy.qualifyingQuantity) break;

        const chosenQual = availQual.slice(0, discount.bxgy.qualifyingQuantity);
        const chosenQualIds = new Set(chosenQual.map(s => s.slotId));

        // Pick distinct reward units from remaining unused slots (lowest value first, standard retail BXGY)
        const availRew = slots
          .filter(s => !usedSlots.has(s.slotId) && !chosenQualIds.has(s.slotId) && s.isReward)
          .sort((a, b) => a.unitValue - b.unitValue);
        if (availRew.length < discount.bxgy.rewardQuantity) break;

        const chosenRew = availRew.slice(0, discount.bxgy.rewardQuantity);
        for (const q of chosenQual) usedSlots.add(q.slotId);
        for (const r of chosenRew) {
          usedSlots.add(r.slotId);
          const pct = discount.bxgy.rewardType === 'free' ? 100 : discount.bxgy.rewardPercent;
          merchandiseAmount += Math.min(r.unitValue, Math.floor((r.unitValue * pct) / 100));
          rewardedLines.add(r.lineId);
        }
        bundlesApplied += 1;
      }

      if (merchandiseAmount <= 0) {
        if (isEntered) {
          const needTotal =
            discount.bxgy.qualifyingQuantity +
            (discount.bxgy.rewardScope === 'same' ? discount.bxgy.rewardQuantity : 0);
          rejected.push({
            discountId: discount.id,
            code: discount.code,
            title: discount.title,
            reasonCode: 'no-eligible-items',
            message: `Add enough qualifying & reward jerseys (e.g. ${needTotal} items for Buy ${discount.bxgy.qualifyingQuantity}, Get ${discount.bxgy.rewardQuantity}) to apply "${discount.code}".`,
          });
        }
        continue;
      }
      eligibleLineIds = [...rewardedLines];
    } else if (discount.type === 'percentage-order') {
      const orderBase =
        merchandiseSubtotal +
        (discount.eligibility.includePersonalizationFees ? personalizationSubtotal : 0);
      merchandiseAmount = Math.min(orderBase, Math.floor((orderBase * discount.value) / 100));
      eligibleLineIds = input.lines.map(l => l.lineId);
    } else if (discount.type === 'fixed-order') {
      const orderBase =
        merchandiseSubtotal +
        (discount.eligibility.includePersonalizationFees ? personalizationSubtotal : 0);
      merchandiseAmount = Math.min(orderBase, discount.value);
      eligibleLineIds = input.lines.map(l => l.lineId);
    } else if (discount.type === 'free-delivery') {
      deliveryAmount =
        deliveryFee > 0
          ? discount.maxDeliveryFeeCovered !== null
            ? Math.min(deliveryFee, discount.maxDeliveryFeeCovered)
            : deliveryFee
          : 0;
      eligibleLineIds = input.lines.map(l => l.lineId);
      // Allow free-delivery code to attach in bag preview (where deliveryFee === 0) if minimum requirements passed
    }

    qualified.push({ discount, merchandiseAmount, deliveryAmount, eligibleLineIds });
  }

  // Deterministic combination & stacking selection:
  // Sort by: entered code priority when non-combinable, then total value descending, then product -> order -> delivery
  const classOrder = { product: 1, order: 2, delivery: 3 };
  qualified.sort((a, b) => {
    const scoreA = a.merchandiseAmount + a.deliveryAmount;
    const scoreB = b.merchandiseAmount + b.deliveryAmount;
    if (a.discount.method !== b.discount.method) return a.discount.method === 'code' ? -1 : 1;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return classOrder[discountClass(a.discount.type)] - classOrder[discountClass(b.discount.type)];
  });

  const selected: QualifiedCandidate[] = [];
  for (const cand of qualified) {
    const conflict = selected.find(existing => !canCombine(existing.discount, cand.discount));
    if (conflict) {
      if (cand.discount.method === 'code') {
        rejected.push({
          discountId: cand.discount.id,
          code: cand.discount.code,
          title: cand.discount.title,
          reasonCode: 'incompatible-combination',
          message: `"${cand.discount.code}" cannot be combined with "${conflict.discount.code || conflict.discount.title}".`,
        });
      }
      continue;
    }
    selected.push(cand);
  }

  // Recompute exact sequential amounts: Product/BXGY -> Order -> Delivery
  selected.sort(
    (a, b) =>
      classOrder[discountClass(a.discount.type)] - classOrder[discountClass(b.discount.type)],
  );

  const maxDiscountableMerch =
    merchandiseSubtotal +
    (selected.some(s => s.discount.eligibility.includePersonalizationFees)
      ? personalizationSubtotal
      : 0);
  let remainingMerch = maxDiscountableMerch;
  let remainingDelivery = deliveryFee;
  let totalMerchDiscount = 0;
  let totalDeliveryDiscount = 0;
  const applied: AppliedOrderDiscountSnapshot[] = [];

  for (const item of selected) {
    const cls = discountClass(item.discount.type);
    let mAmt = 0;
    let dAmt = 0;

    if (cls === 'product') {
      mAmt = Math.min(remainingMerch, item.merchandiseAmount);
      remainingMerch -= mAmt;
    } else if (cls === 'order') {
      const base = remainingMerch;
      mAmt =
        item.discount.type === 'percentage-order'
          ? Math.min(base, Math.floor((base * item.discount.value) / 100))
          : Math.min(base, item.discount.value);
      remainingMerch -= mAmt;
    } else if (cls === 'delivery') {
      dAmt = Math.min(
        remainingDelivery,
        item.discount.maxDeliveryFeeCovered !== null
          ? Math.min(remainingDelivery, item.discount.maxDeliveryFeeCovered)
          : remainingDelivery,
      );
      remainingDelivery -= dAmt;
    }

    if (mAmt === 0 && dAmt === 0 && item.discount.type !== 'free-delivery') continue;

    totalMerchDiscount += mAmt;
    totalDeliveryDiscount += dAmt;
    applied.push({
      discountId: item.discount.id,
      code: item.discount.code,
      title: item.discount.title || item.discount.name,
      method: item.discount.method,
      type: item.discount.type,
      merchandiseDiscount: mAmt,
      deliveryDiscount: dAmt,
      eligibleLineIds: item.eligibleLineIds,
      summary:
        item.discount.type === 'free-delivery'
          ? dAmt > 0
            ? `Free delivery (−TZS ${dAmt.toLocaleString('en-TZ')})`
            : 'Free delivery eligible at checkout'
          : `−TZS ${mAmt.toLocaleString('en-TZ')}`,
    });
  }

  const finalSubtotal = Math.max(0, rawSubtotal - totalMerchDiscount);
  const finalDeliveryFee = Math.max(0, deliveryFee - totalDeliveryDiscount);

  return {
    merchandiseSubtotal,
    personalizationSubtotal,
    rawSubtotal,
    deliveryFee,
    merchandiseDiscount: totalMerchDiscount,
    deliveryDiscount: totalDeliveryDiscount,
    totalDiscount: totalMerchDiscount + totalDeliveryDiscount,
    finalSubtotal,
    finalDeliveryFee,
    finalTotal: finalSubtotal + finalDeliveryFee,
    applied,
    rejected,
    ineligibleLineReasons,
  };
}

export function summarizeDiscounts(state: DiscountsState, nowIso = new Date().toISOString()) {
  const nonArchived = state.discounts.filter(d => d.status !== 'archived');
  const activeRedemptions = state.redemptions.filter(r => r.status === 'active');
  return {
    activeCount: nonArchived.filter(d => effectiveDiscountStatus(d, nowIso) === 'active').length,
    scheduledCount: nonArchived.filter(d => effectiveDiscountStatus(d, nowIso) === 'scheduled')
      .length,
    expiredCount: nonArchived.filter(d => effectiveDiscountStatus(d, nowIso) === 'expired').length,
    draftCount: nonArchived.filter(d => effectiveDiscountStatus(d, nowIso) === 'draft').length,
    disabledCount: nonArchived.filter(d => effectiveDiscountStatus(d, nowIso) === 'disabled')
      .length,
    redemptionCount: activeRedemptions.length,
    totalDiscountValue: activeRedemptions.reduce((s, r) => s + r.totalDiscount, 0),
  };
}
