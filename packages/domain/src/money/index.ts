import {
  currency,
  defaultLocale,
  locales,
  type OrderTaxComputation,
  type TaxSettings,
} from '@jerseytz/contracts';

const priceFormatter = new Intl.NumberFormat(locales[defaultLocale].format, {
  style: 'currency',
  currency,
  currencyDisplay: 'code',
  maximumFractionDigits: 0,
});

export function isSafeTzsAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function formatPrice(amount: number): string {
  return priceFormatter.format(Math.round(amount));
}

export function configuredTotal(unitPrice: number, printingFee: number, quantity: number): number {
  return quantity * (unitPrice + printingFee);
}

export function calculateConfiguredTax(
  params: {
    merchandiseAfterDiscount: number;
    personalizationTotal: number;
    deliveryFee: number;
    categories?: readonly string[];
  },
  taxSettings: TaxSettings,
  nowIso = new Date().toISOString(),
): OrderTaxComputation {
  if (!taxSettings.enabled) {
    return {
      applied: false,
      ruleId: null,
      ruleName: null,
      ratePct: 0,
      inclusive: true,
      taxableAmount: 0,
      taxAmount: 0,
    };
  }
  const nowMs = Date.parse(nowIso);
  const activeRule = taxSettings.rules.find(rule => {
    if (!rule.active || rule.ratePct <= 0) return false;
    const effMs = Date.parse(rule.effectiveFrom);
    if (!Number.isNaN(effMs) && effMs > nowMs) return false;
    if (rule.eligibleCategories.includes('all') || !params.categories?.length) return true;
    return params.categories.some(cat => rule.eligibleCategories.includes(cat as 'club'));
  });

  if (!activeRule) {
    return {
      applied: false,
      ruleId: null,
      ruleName: null,
      ratePct: 0,
      inclusive: true,
      taxableAmount: 0,
      taxAmount: 0,
    };
  }

  const base =
    taxSettings.taxBasis === 'subtotal-plus-delivery'
      ? Math.max(0, params.merchandiseAfterDiscount) +
        Math.max(0, params.personalizationTotal) +
        Math.max(0, params.deliveryFee)
      : taxSettings.taxBasis === 'merchandise-plus-personalization'
        ? Math.max(0, params.merchandiseAfterDiscount) + Math.max(0, params.personalizationTotal)
        : Math.max(0, params.merchandiseAfterDiscount);

  const taxAmount = activeRule.inclusive
    ? Math.round(base - base / (1 + activeRule.ratePct / 100))
    : Math.round(base * (activeRule.ratePct / 100));

  return {
    applied: true,
    ruleId: activeRule.id,
    ruleName: activeRule.name,
    ratePct: activeRule.ratePct,
    inclusive: activeRule.inclusive,
    taxableAmount: base,
    taxAmount,
  };
}
