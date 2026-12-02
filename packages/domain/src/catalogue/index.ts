import {
  categories,
  currency,
  jerseyTypes,
  sizes,
  type Category,
  type JerseyType,
  type PersonalizationConfig,
  type Product,
  type Size,
} from '@jerseytz/contracts';

export const MAX_CATALOGUE_PRICE_TZS = 50_000_000 as const;

export const VALID_PRODUCT_STATUSES = ['draft', 'active', 'archived'] as const;
export type ProductLifecycleStatus = (typeof VALID_PRODUCT_STATUSES)[number];

export const VALID_COLLECTION_RULE_FIELDS = [
  'category',
  'brand',
  'team',
  'league',
  'season',
  'jerseyType',
  'productType',
  'price',
  'featured',
  'tag',
  'available',
] as const;
export type CollectionRuleField = (typeof VALID_COLLECTION_RULE_FIELDS)[number];

export const VALID_COLLECTION_RULE_OPERATORS = ['is', 'at-least', 'at-most'] as const;
export type CollectionRuleOperator = (typeof VALID_COLLECTION_RULE_OPERATORS)[number];

export interface ValidatedCollectionRule {
  field: CollectionRuleField;
  operator: CollectionRuleOperator;
  value: string;
}

export interface PriceSnapshot {
  currency: typeof currency;
  unitPriceTzs: number;
  compareAtPriceTzs: number | null;
  personalizationFeeTzs: number;
  capturedAtIso: string;
}

export function productSelection(product: Product, editionId: string, size?: Size) {
  const edition = product.editions?.find(option => option.id === editionId);
  const variants = edition?.variants ?? product.variants;
  const variant = variants.find(option => option.size === size);
  const inventory = variant?.inventory ?? product.inventory;
  const price = variant?.price ?? edition?.price ?? product.price;
  return { edition, variants, variant, inventory, price };
}

export function mediaUrl(media: { key: string }): string {
  if (
    media.key.startsWith('/') ||
    media.key.startsWith('http://') ||
    media.key.startsWith('https://')
  ) {
    return media.key;
  }
  return `/catalogue-media/${media.key}`;
}

/**
 * Serializes structured data safely for inline `<script type="application/ld+json">` tags.
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 so user/admin strings containing `</script>`
 * or HTML comments cannot break out of the script element while preserving valid JSON.
 */
export function serializeSafeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function normalizeCatalogueSlug(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function isValidCatalogueSlug(slug: string): boolean {
  return slug.length >= 2 && slug.length <= 120 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

export function normalizeSku(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9._/-]/g, '');
}

export function isValidSku(sku: string): boolean {
  return sku.length >= 2 && sku.length <= 80 && /^[A-Z0-9][A-Z0-9._/-]*$/.test(sku);
}

export function isValidSeasonLabel(season: string): boolean {
  const trimmed = season.trim();
  if (!trimmed || trimmed.length > 40) return false;
  return /^[A-Za-z0-9][A-Za-z0-9 /'’-]*$/.test(trimmed);
}

export function validateCommercialPricing(input: {
  priceTzs: number;
  compareAtPriceTzs?: number | null;
  costPriceTzs?: number | null;
  currencyCode?: string;
}): string[] {
  const errors: string[] = [];
  if (input.currencyCode !== undefined && input.currencyCode !== currency) {
    errors.push(`Unsupported currency "${input.currencyCode}". Only ${currency} is supported.`);
  }
  if (
    !Number.isSafeInteger(input.priceTzs) ||
    input.priceTzs < 0 ||
    input.priceTzs > MAX_CATALOGUE_PRICE_TZS
  ) {
    errors.push(
      `Selling price must be an integer between 0 and ${MAX_CATALOGUE_PRICE_TZS} ${currency}.`,
    );
  }
  if (input.compareAtPriceTzs !== undefined && input.compareAtPriceTzs !== null) {
    if (
      !Number.isSafeInteger(input.compareAtPriceTzs) ||
      input.compareAtPriceTzs <= input.priceTzs ||
      input.compareAtPriceTzs > MAX_CATALOGUE_PRICE_TZS
    ) {
      errors.push('Compare-at price must be an integer strictly greater than the selling price.');
    }
  }
  if (input.costPriceTzs !== undefined && input.costPriceTzs !== null) {
    if (
      !Number.isSafeInteger(input.costPriceTzs) ||
      input.costPriceTzs < 0 ||
      input.costPriceTzs > MAX_CATALOGUE_PRICE_TZS
    ) {
      errors.push(
        `Unit cost must be an integer between 0 and ${MAX_CATALOGUE_PRICE_TZS} ${currency}.`,
      );
    }
  }
  return errors;
}

export function resolveVariantCommercialPricing(input: {
  productPriceTzs: number;
  productCompareAtPriceTzs: number | null;
  productCostPriceTzs: number | null;
  variantPriceOverrideTzs?: number | null;
  variantCompareAtPriceOverrideTzs?: number | null;
  variantCostOverrideTzs?: number | null;
  personalizationFeeTzs?: number;
  canViewCost?: boolean;
}): {
  currency: typeof currency;
  sellingPriceTzs: number;
  compareAtPriceTzs: number | null;
  costPriceTzs: number | null;
  personalizationFeeTzs: number;
} {
  const sellingPriceTzs = input.variantPriceOverrideTzs ?? input.productPriceTzs;
  const rawCompareAt = input.variantCompareAtPriceOverrideTzs ?? input.productCompareAtPriceTzs;
  const compareAtPriceTzs =
    rawCompareAt !== null && rawCompareAt > sellingPriceTzs ? rawCompareAt : null;
  const resolvedCost = input.variantCostOverrideTzs ?? input.productCostPriceTzs;
  return {
    currency,
    sellingPriceTzs,
    compareAtPriceTzs,
    costPriceTzs: input.canViewCost ? resolvedCost : null,
    personalizationFeeTzs: input.personalizationFeeTzs ?? 0,
  };
}

export function buildVariantPriceSnapshot(input: {
  unitPriceTzs: number;
  compareAtPriceTzs: number | null;
  personalizationFeeTzs?: number;
  now?: Date;
}): PriceSnapshot {
  return {
    currency,
    unitPriceTzs: input.unitPriceTzs,
    compareAtPriceTzs:
      input.compareAtPriceTzs !== null && input.compareAtPriceTzs > input.unitPriceTzs
        ? input.compareAtPriceTzs
        : null,
    personalizationFeeTzs: input.personalizationFeeTzs ?? 0,
    capturedAtIso: (input.now ?? new Date()).toISOString(),
  };
}

export function validateVariantUniqueness(
  variants: ReadonlyArray<{
    id?: string;
    size: string;
    editionCode?: string | null;
    sku: string;
    priceOverrideTzs?: number | null;
    compareAtPriceOverrideTzs?: number | null;
    costOverrideTzs?: number | null;
  }>,
  productBasePriceTzs: number,
): string[] {
  const errors: string[] = [];
  const seenCombos = new Set<string>();
  const seenSkus = new Set<string>();
  const validSizes = new Set<string>(sizes);

  for (const variant of variants) {
    if (!validSizes.has(variant.size)) {
      errors.push(`Invalid jersey size "${variant.size}".`);
    }
    const comboKey = `${variant.size}::${(variant.editionCode ?? 'default').trim().toLowerCase()}`;
    if (seenCombos.has(comboKey)) {
      errors.push(
        `Duplicate variant option combination (${variant.size}, ${variant.editionCode ?? 'default'}).`,
      );
    }
    seenCombos.add(comboKey);

    const normalizedSku = normalizeSku(variant.sku);
    if (!isValidSku(normalizedSku)) {
      errors.push(`Invalid SKU "${variant.sku}" for size ${variant.size}.`);
    } else if (seenSkus.has(normalizedSku)) {
      errors.push(`Duplicate SKU "${normalizedSku}" within product variants.`);
    } else {
      seenSkus.add(normalizedSku);
    }

    if (variant.priceOverrideTzs !== undefined && variant.priceOverrideTzs !== null) {
      errors.push(
        ...validateCommercialPricing({
          priceTzs: variant.priceOverrideTzs,
          compareAtPriceTzs: variant.compareAtPriceOverrideTzs ?? null,
          costPriceTzs: variant.costOverrideTzs ?? null,
        }),
      );
    } else if (
      variant.compareAtPriceOverrideTzs !== undefined &&
      variant.compareAtPriceOverrideTzs !== null &&
      variant.compareAtPriceOverrideTzs <= productBasePriceTzs
    ) {
      errors.push(
        `Variant ${variant.size} compare-at price override must exceed base price (${productBasePriceTzs} ${currency}).`,
      );
    }
  }
  return errors;
}

export function validateProductLifecycleTransition(
  fromStatus: ProductLifecycleStatus,
  toStatus: ProductLifecycleStatus,
): { allowed: boolean; reason?: string } {
  if (fromStatus === toStatus) return { allowed: true };
  if (fromStatus === 'archived' && toStatus === 'active') {
    return {
      allowed: false,
      reason:
        'Archived products must be restored to draft and re-validated before republication to active.',
    };
  }
  return { allowed: true };
}

export function validateProductPublicationReadiness(input: {
  name: string;
  slug: string;
  description: string;
  category: string;
  jerseyType: string;
  season: string;
  edition: string;
  brandId: string | null | undefined;
  brandActive?: boolean;
  teamId: string | null | undefined;
  teamActive?: boolean;
  priceTzs: number;
  compareAtPriceTzs?: number | null;
  costPriceTzs?: number | null;
  mediaCount: number;
  hasUnreadyMedia?: boolean;
  variants: ReadonlyArray<{
    size: string;
    editionCode?: string | null;
    sku: string;
    active: boolean;
    priceOverrideTzs?: number | null;
    compareAtPriceOverrideTzs?: number | null;
    costOverrideTzs?: number | null;
  }>;
  personalization?:
    | (PersonalizationConfig & {
        enabled: boolean;
      })
    | null;
}): { ready: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.name.trim()) {
    errors.push('Product name is required before publication.');
  }
  if (!isValidCatalogueSlug(input.slug)) {
    errors.push('A valid URL slug is required before publication.');
  }
  if (!input.description.trim()) {
    errors.push('Product description is required before publication.');
  }
  const validCategories = new Set<string>(categories.map(([id]) => id));
  if (!validCategories.has(input.category)) {
    errors.push(`Invalid product category "${input.category}".`);
  }
  const validJerseyTypes = new Set<string>(jerseyTypes.map(([id]) => id));
  if (!validJerseyTypes.has(input.jerseyType)) {
    errors.push(`Invalid jersey designation "${input.jerseyType}".`);
  }
  if (!isValidSeasonLabel(input.season)) {
    errors.push('A valid season or retro era label is required before publication.');
  }
  if (!input.edition.trim()) {
    errors.push('Jersey edition label is required before publication.');
  }
  if (!input.brandId || input.brandActive === false) {
    errors.push('An active brand must be assigned before publication.');
  }
  if (
    (input.category === 'club' || input.category === 'national') &&
    (!input.teamId || input.teamActive === false)
  ) {
    errors.push('Club and national jerseys require an active team assignment before publication.');
  }

  errors.push(
    ...validateCommercialPricing({
      priceTzs: input.priceTzs,
      compareAtPriceTzs: input.compareAtPriceTzs ?? null,
      costPriceTzs: input.costPriceTzs ?? null,
    }),
  );
  if (input.priceTzs <= 0) {
    errors.push('Published products must have a positive selling price in TZS.');
  }

  if (input.mediaCount < 1) {
    errors.push('At least one ready product image is required before publication.');
  }
  if (input.hasUnreadyMedia) {
    errors.push('All associated product media must finish processing before publication.');
  }

  errors.push(...validateVariantUniqueness(input.variants, input.priceTzs));
  const activeVariants = input.variants.filter(v => v.active);
  if (activeVariants.length < 1) {
    errors.push('At least one active size variant is required before publication.');
  }

  if (input.personalization?.enabled) {
    const allowName = input.personalization.allowName !== false;
    const allowNumber = input.personalization.allowNumber !== false;
    if (!allowName && !allowNumber) {
      errors.push('Personalization must allow name printing, number printing, or both.');
    }
    if (
      !Number.isSafeInteger(input.personalization.fee) ||
      input.personalization.fee < 0 ||
      input.personalization.fee > MAX_CATALOGUE_PRICE_TZS
    ) {
      errors.push('Personalization surcharge must be a non-negative integer in TZS.');
    }
    if (
      !Number.isSafeInteger(input.personalization.maxNameLength) ||
      input.personalization.maxNameLength < 1 ||
      input.personalization.maxNameLength > 24
    ) {
      errors.push('Personalization maximum name length must be between 1 and 24 characters.');
    }
    if (
      !Number.isSafeInteger(input.personalization.minNumber) ||
      !Number.isSafeInteger(input.personalization.maxNumber) ||
      input.personalization.minNumber < 0 ||
      input.personalization.maxNumber > 999 ||
      input.personalization.minNumber > input.personalization.maxNumber
    ) {
      errors.push('Personalization number range is invalid.');
    }
  }

  return { ready: errors.length === 0, errors };
}

export function validateCollectionRule(rule: { field: string; operator: string; value: string }): {
  valid: boolean;
  normalized?: ValidatedCollectionRule;
  error?: string;
} {
  if (!(VALID_COLLECTION_RULE_FIELDS as readonly string[]).includes(rule.field)) {
    return { valid: false, error: `Unsupported collection rule field "${rule.field}".` };
  }
  if (!(VALID_COLLECTION_RULE_OPERATORS as readonly string[]).includes(rule.operator)) {
    return { valid: false, error: `Unsupported collection rule operator "${rule.operator}".` };
  }
  const field = rule.field as CollectionRuleField;
  const operator = rule.operator as CollectionRuleOperator;
  const value = rule.value.trim();
  if (!value || value.length > 120) {
    return { valid: false, error: `Collection rule value for "${field}" must be 1–120 chars.` };
  }
  if (field === 'price') {
    const num = Number(value);
    if (!Number.isSafeInteger(num) || num < 0) {
      return { valid: false, error: 'Price collection rule value must be a non-negative integer.' };
    }
  } else if (operator !== 'is') {
    return {
      valid: false,
      error: `Operator "${operator}" is only supported for numeric price rules.`,
    };
  }
  return { valid: true, normalized: { field, operator, value } };
}

export interface EvaluableCollectionProduct {
  id: string;
  category: Category | string;
  brandId: string | null;
  brandSlug?: string | null;
  teamId: string | null;
  teamSlug?: string | null;
  leagueIds: readonly string[];
  season: string;
  jerseyType: JerseyType | string;
  productType: string;
  priceTzs: number;
  featured: boolean;
  tags: readonly string[];
  isAvailableForPurchase: boolean;
}

export function matchesCollectionRule(
  product: EvaluableCollectionProduct,
  rule: ValidatedCollectionRule,
): boolean {
  const target = rule.value.trim().toLowerCase();
  switch (rule.field) {
    case 'category':
      return product.category.toLowerCase() === target;
    case 'brand':
      return (
        product.brandId?.toLowerCase() === target || product.brandSlug?.toLowerCase() === target
      );
    case 'team':
      return product.teamId?.toLowerCase() === target || product.teamSlug?.toLowerCase() === target;
    case 'league':
      return product.leagueIds.some(id => id.toLowerCase() === target);
    case 'season':
      return product.season.trim().toLowerCase() === target;
    case 'jerseyType':
      return product.jerseyType.toLowerCase() === target;
    case 'productType':
      return product.productType.trim().toLowerCase() === target;
    case 'featured':
      return String(product.featured) === target;
    case 'available':
      return String(product.isAvailableForPurchase) === target;
    case 'tag':
      return product.tags.some(tag => tag.trim().toLowerCase() === target);
    case 'price': {
      const threshold = Number(rule.value);
      if (!Number.isFinite(threshold)) return false;
      if (rule.operator === 'at-least') return product.priceTzs >= threshold;
      if (rule.operator === 'at-most') return product.priceTzs <= threshold;
      return product.priceTzs === threshold;
    }
  }
}

export function evaluateCollectionRules(
  products: ReadonlyArray<EvaluableCollectionProduct>,
  matchMode: 'all' | 'any',
  rules: ReadonlyArray<ValidatedCollectionRule>,
): string[] {
  if (rules.length === 0) return [];
  return products
    .filter(product =>
      matchMode === 'any'
        ? rules.some(rule => matchesCollectionRule(product, rule))
        : rules.every(rule => matchesCollectionRule(product, rule)),
    )
    .map(product => product.id);
}

const FORMULA_INJECTION_PREFIXES = new Set(['=', '+', '-', '@', '\t', '\r']);

/**
 * Protects exported CSV cells against spreadsheet formula execution (CWE-1236)
 * when opened in Excel, LibreOffice Calc, or Google Sheets.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = String(value);
  if (raw.length === 0) return '';
  const firstChar = raw[0] ?? '';
  const guarded =
    FORMULA_INJECTION_PREFIXES.has(firstChar) && !/^-[0-9]+(?:\.[0-9]+)?$/.test(raw)
      ? `'${raw}`
      : raw;
  if (/[",\r\n]/.test(guarded)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}

export function formatCsvRow(cells: readonly unknown[]): string {
  return cells.map(cell => sanitizeCsvCell(cell)).join(',');
}
