import { categories, jerseyTypes, sizes } from '@jerseytz/contracts';
import {
  conditionFields,
  modules,
  statuses,
  type Catalogue,
  type Entity,
  type ManagedProduct,
  type Media,
  type Module,
} from './model.ts';

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const id = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,99}$/;
const natural = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000;
const optionalNatural = (value: unknown) => value === null || natural(value);
const text = (value: unknown, limit = 10_000) => typeof value === 'string' && value.length <= limit;
const flag = (value: unknown) => typeof value === 'boolean';
const validDate = (value: unknown) =>
  value === null || (typeof value === 'string' && Number.isFinite(Date.parse(value)));
export const uploadedMediaKey = /^[0-9a-f]{64}\.(?:jpg|png|webp|gif)$/;
const assetKey =
  /^\/images\/(?:campaign|products|storefront|collections|brands|catalogue(?:\/clubs)?)\/[a-z0-9-]+\.(?:webp|svg|png|jpg)$/;
export const isLocalAsset = (key: string) => assetKey.test(key);

function validMedia(media: Media | undefined) {
  return (
    media === undefined ||
    (!!media &&
      typeof media.key === 'string' &&
      (uploadedMediaKey.test(media.key) || assetKey.test(media.key)) &&
      text(media.alt, 300))
  );
}

function unique(values: string[]) {
  return new Set(values).size === values.length;
}

export function validateProduct(product: ManagedProduct, data: Catalogue): string | undefined {
  const team = data.teams.find(item => item.id === product.teamId);
  const brand = data.brands.find(item => item.id === product.brandId);
  const printing = product.personalization;
  if (!product.name.trim() || !slug.test(product.slug))
    return 'Enter a product name and a valid URL slug.';
  if ((product.teamId && !team) || (product.brandId && !brand))
    return 'Choose an existing team and brand.';
  if (
    team &&
    (product.category === 'club' || product.category === 'national') &&
    team.type !== product.category
  )
    return 'The team type must match the product category.';
  if (
    !natural(product.price) ||
    !optionalNatural(product.compareAtPrice) ||
    !optionalNatural(product.cost)
  )
    return 'Prices and costs must be non-negative whole TZS amounts.';
  if (product.compareAtPrice !== null && product.compareAtPrice <= product.price)
    return 'Compare-at price must be greater than the selling price.';
  if (!unique(product.variants.map(variant => variant.size))) return 'Each size can appear once.';
  if (
    product.variants.some(
      variant =>
        !variant.sku.trim() ||
        !optionalNatural(variant.price) ||
        !optionalNatural(variant.quantity) ||
        !natural(variant.threshold) ||
        (variant.tracked && variant.quantity === null),
    )
  )
    return 'Every variant needs an SKU and valid pricing and stock. Tracked variants need a quantity.';
  if (
    !natural(printing.fee) ||
    !natural(printing.minNumber) ||
    !natural(printing.maxNumber) ||
    printing.maxNumber > 999 ||
    printing.minNumber > printing.maxNumber ||
    !natural(printing.maxNameLength) ||
    printing.maxNameLength < 1 ||
    printing.maxNameLength > 50 ||
    (printing.enabled && !printing.allowName && !printing.allowNumber)
  )
    return 'Check the personalization options, fee and limits.';
  if (product.status === 'active') {
    if (
      !product.description.trim() ||
      !product.season.trim() ||
      !product.edition.trim() ||
      !product.type.trim() ||
      !brand ||
      ((product.category === 'club' || product.category === 'national') && !team) ||
      !product.variants.some(variant => variant.active)
    ) {
      return 'Before publishing, add a description, season, edition, product type, brand, applicable team and at least one active variant.';
    }
  }
}

type RecordItem = Entity | ManagedProduct;
function validBase(record: RecordItem) {
  return (
    !!record &&
    typeof record.id === 'string' &&
    id.test(record.id) &&
    typeof record.slug === 'string' &&
    record.slug.length <= 100 &&
    slug.test(record.slug) &&
    text(record.name, 160) &&
    !!record.name.trim() &&
    text(record.description) &&
    statuses.includes(record.status) &&
    validDate(record.updatedAt)
  );
}

function validProductShape(product: ManagedProduct) {
  const printing = product.personalization;
  return (
    [
      product.type,
      product.shortDescription,
      product.teamId,
      product.brandId,
      product.edition,
      product.fit,
      product.material,
      product.care,
      product.season,
      product.seoTitle,
      product.seoDescription,
    ].every(value => text(value, 2000)) &&
    flag(product.visible) &&
    (product.featured === undefined || flag(product.featured)) &&
    validDate(product.createdAt) &&
    categories.some(([value]) => value === product.category) &&
    jerseyTypes.some(([value]) => value === product.jerseyType) &&
    Array.isArray(product.tags) &&
    product.tags.length <= 40 &&
    product.tags.every(tag => text(tag, 80)) &&
    Array.isArray(product.aliases) &&
    product.aliases.every(
      alias => typeof alias === 'string' && alias.length <= 100 && slug.test(alias),
    ) &&
    Array.isArray(product.media) &&
    product.media.length <= 20 &&
    product.media.every(media => !!media && validMedia(media)) &&
    Array.isArray(product.variants) &&
    product.variants.length <= sizes.length &&
    unique(product.variants.map(variant => variant.id)) &&
    product.variants.every(
      variant =>
        variant &&
        typeof variant.id === 'string' &&
        id.test(variant.id) &&
        sizes.includes(variant.size) &&
        text(variant.sku, 120) &&
        text(variant.barcode, 120) &&
        flag(variant.active) &&
        flag(variant.tracked),
    ) &&
    printing &&
    flag(printing.enabled) &&
    flag(printing.allowName) &&
    flag(printing.allowNumber) &&
    text(printing.instructions, 2000)
  );
}

export function validateCatalogue(candidate: unknown, current?: Catalogue): string | undefined {
  try {
    const data = candidate as Catalogue;
    if (!data || !natural(data.revision)) return 'Invalid catalogue revision.';
    for (const module of modules) {
      const records: RecordItem[] = data[module];
      if (!Array.isArray(records) || records.length > 3000 || !records.every(validBase))
        return `Check names and URL slugs for ${module}.`;
      if (!unique(records.map(record => record.id)) || !unique(records.map(record => record.slug)))
        return `Each ${module} record must have a unique ID and URL slug.`;
      if (
        current?.[module].some(
          record => !records.some(next => next.id === record.id) && record.status === 'active',
        )
      )
        return 'Archive an active record before deleting it.';
    }
    for (const product of data.products) {
      if (!validProductShape(product))
        return 'Invalid product information or variant configuration.';
      const error = validateProduct(product, data);
      if (error) return `${product.name}. ${error}`;
    }
    if (!unique(data.products.flatMap(product => [product.slug, ...product.aliases])))
      return 'Product URLs and earlier slugs must remain unique.';
    if (
      !unique(
        data.products.flatMap(product =>
          product.variants.map(variant => variant.sku.trim().toUpperCase()),
        ),
      )
    )
      return 'Variant SKUs must be unique across the catalogue.';
    const references = {
      brand: data.brands,
      team: data.teams,
      league: data.leagues,
    };
    const exists = (module: Module, target: string) =>
      data[module].some(record => record.id === target);
    for (const team of data.teams) {
      if (
        !text(team.shortName, 100) ||
        !text(team.country, 100) ||
        !team.country.trim() ||
        !validMedia(team.image) ||
        !['club', 'national'].includes(team.type) ||
        !text(team.leagueId, 100) ||
        (team.type === 'national' && !!team.leagueId) ||
        (team.leagueId && !exists('leagues', team.leagueId)) ||
        ![team.primaryColour, team.secondaryColour].every(
          colour => colour === '' || /^#[0-9a-f]{6}$/i.test(colour),
        )
      ) {
        return 'Check team country, colours and league references. National teams cannot use a domestic league.';
      }
    }
    for (const league of data.leagues)
      if (
        !text(league.country, 100) ||
        !league.country.trim() ||
        !natural(league.order) ||
        !validMedia(league.image)
      )
        return 'Check league country, display order and logo.';
    for (const brand of data.brands) {
      if (
        !text(brand.website, 500) ||
        (brand.website && !/^https?:\/\/[^\s]+$/i.test(brand.website)) ||
        !natural(brand.order) ||
        !flag(brand.visible) ||
        !validMedia(brand.image)
      )
        return 'Check the brand website, display order and logo.';
    }
    for (const collection of data.collections) {
      if (
        !validMedia(collection.image) ||
        !natural(collection.order) ||
        !flag(collection.visible) ||
        !text(collection.seoTitle, 160) ||
        !text(collection.seoDescription, 400) ||
        (collection.landing !== undefined &&
          !['/shop/club-jerseys', '/shop/national-teams'].includes(collection.landing)) ||
        (collection.comingSoon !== undefined && !flag(collection.comingSoon)) ||
        !['manual', 'automated'].includes(collection.type) ||
        !['all', 'any'].includes(collection.match) ||
        !Array.isArray(collection.productIds) ||
        !unique(collection.productIds) ||
        collection.productIds.some(target => !exists('products', target)) ||
        !Array.isArray(collection.conditions) ||
        collection.conditions.length > 24 ||
        collection.conditions.some(
          rule =>
            !rule ||
            !conditionFields.includes(rule.field) ||
            !text(rule.value, 160) ||
            !rule.value.trim() ||
            (rule.field === 'price'
              ? !['is', 'at-least', 'at-most'].includes(rule.operator) ||
                !/^\d+$/.test(rule.value) ||
                !natural(Number(rule.value))
              : rule.operator !== 'is') ||
            (rule.field in references &&
              !references[rule.field as keyof typeof references].some(
                entity => entity.id === rule.value,
              )) ||
            (rule.field === 'category' && !categories.some(([value]) => value === rule.value)) ||
            (rule.field === 'jerseyType' && !jerseyTypes.some(([value]) => value === rule.value)),
        )
      ) {
        return 'Check collection settings, matching rules and product references.';
      }
    }
  } catch {
    return 'Malformed catalogue data.';
  }
}

export function deletionReason(data: Catalogue, module: Module, id: string): string | undefined {
  if (
    module === 'products' &&
    data.collections.some(collection => collection.productIds.includes(id))
  )
    return 'Remove this product from its manual collections before deleting it.';
  if (module === 'teams' && data.products.some(product => product.teamId === id))
    return 'Reassign products using this team before deleting it.';
  if (module === 'brands' && data.products.some(product => product.brandId === id))
    return 'Reassign products using this brand before deleting it.';
  if (module === 'leagues' && data.teams.some(team => team.leagueId === id))
    return 'Reassign teams using this league before deleting it.';
  const condition = { teams: 'team', brands: 'brand', leagues: 'league' }[
    module as 'teams' | 'brands' | 'leagues'
  ];
  if (
    condition &&
    data.collections.some(collection =>
      collection.conditions.some(rule => rule.field === condition && rule.value === id),
    )
  )
    return 'Update automated collection rules referencing this record before deleting it.';
  if (data[module].some(record => record.id === id && record.status === 'active'))
    return 'Archive this record before deleting it.';
}
