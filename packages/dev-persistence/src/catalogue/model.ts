import {
  brands,
  collections,
  leagues,
  products,
  type Product,
  type Size,
} from '@jerseytz/contracts';

export const statuses = ['active', 'draft', 'archived'] as const;
export type Status = (typeof statuses)[number];
export type Media = { key: string; alt: string };
export type Entity = {
  id: string;
  slug: string;
  name: string;
  description: string;
  status: Status;
  updatedAt: string | null;
  image?: Media;
};
export type Team = Entity & {
  shortName: string;
  type: 'club' | 'national';
  country: string;
  leagueId: string;
  primaryColour: string;
  secondaryColour: string;
};
export type LeagueRecord = Entity & { country: string; order: number };
export type Brand = Entity & { website: string; order: number; visible: boolean };
export const conditionFields = [
  'category',
  'brand',
  'team',
  'league',
  'season',
  'jerseyType',
  'price',
  'tag',
] as const;
export type Condition = {
  field: (typeof conditionFields)[number];
  operator: 'is' | 'at-least' | 'at-most';
  value: string;
};
export type ManagedCollection = Entity & {
  type: 'manual' | 'automated';
  productIds: string[];
  match: 'all' | 'any';
  conditions: Condition[];
  visible: boolean;
  order: number;
  seoTitle: string;
  seoDescription: string;
  landing?: string;
  comingSoon?: boolean;
};
export type Variant = {
  id: string;
  size: Size;
  sku: string;
  barcode: string;
  price: number | null;
  quantity: number | null;
  threshold: number;
  tracked: boolean;
  active: boolean;
};
export type Personalization = {
  enabled: boolean;
  allowName: boolean;
  allowNumber: boolean;
  fee: number;
  maxNameLength: number;
  minNumber: number;
  maxNumber: number;
  instructions: string;
};
export type ManagedProduct = Pick<
  Product,
  'id' | 'slug' | 'name' | 'description' | 'category' | 'jerseyType' | 'season' | 'createdAt'
> & {
  shortDescription: string;
  status: Status;
  visible: boolean;
  type: string;
  price: number;
  compareAtPrice: number | null;
  cost: number | null;
  teamId: string;
  brandId: string;
  edition: string;
  fit: string;
  material: string;
  care: string;
  media: Media[];
  variants: Variant[];
  personalization: Personalization;
  tags: string[];
  seoTitle: string;
  seoDescription: string;
  updatedAt: string | null;
  aliases: string[];
  featured?: boolean;
};
export type Catalogue = {
  revision: number;
  products: ManagedProduct[];
  collections: ManagedCollection[];
  teams: Team[];
  leagues: LeagueRecord[];
  brands: Brand[];
};
export type Module = Exclude<keyof Catalogue, 'revision'>;
export const modules = [
  'products',
  'collections',
  'teams',
  'leagues',
  'brands',
] as const satisfies readonly Module[];

export const moduleTitles: Record<Module, string> = {
  products: 'Products',
  collections: 'Collections',
  teams: 'Clubs & teams',
  leagues: 'Leagues',
  brands: 'Brands',
};

export function slugify(value: string) {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const leagueCountries = ['England', 'Spain', 'Germany', 'Italy', 'France', 'Tanzania'];
const collectionCategories = ['club', 'national', 'retro', 'training'] as const;
const base = (id: string, name: string, description = ''): Entity => ({
  id,
  slug: id,
  name,
  description,
  status: 'active',
  updatedAt: null,
});
export const defaultPersonalization: Personalization = {
  enabled: false,
  allowName: true,
  allowNumber: true,
  fee: 5000,
  maxNameLength: 14,
  minNumber: 0,
  maxNumber: 99,
  instructions: '',
};

export function initialCatalogue(): Catalogue {
  return {
    revision: 0,
    leagues: leagues.map(([id, label], order) => ({
      ...base(id, label),
      order,
      country: leagueCountries[order],
    })),
    brands: brands.map(([id, label], order) => ({
      ...base(id, label),
      website: '',
      order,
      visible: true,
      image: { key: `/images/brands/${id}.svg`, alt: label },
    })),
    teams: [...new Map(products.map(product => [product.teamSlug, product])).values()].map(
      product => ({
        ...base(product.teamSlug, product.club ?? product.country),
        shortName: '',
        type: product.club ? 'club' : 'national',
        country: product.country,
        leagueId: product.league ?? '',
        primaryColour: '',
        secondaryColour: '',
        ...(!product.club
          ? {
              image: {
                key: `/images/catalogue/${product.teamSlug}.webp`,
                alt: `${product.country} flag`,
              },
            }
          : {}),
      }),
    ),
    collections: collections.map(({ id, title, description, href }, order) => ({
      ...base(id, title, description),
      type: 'automated',
      match: 'all',
      productIds: [],
      order,
      visible: true,
      status: href ? 'active' : 'draft',
      conditions: [{ field: 'category', operator: 'is', value: collectionCategories[order] }],
      comingSoon: !href,
      landing: href,
      image: { key: `/images/storefront/${id}.webp`, alt: title },
      seoTitle: '',
      seoDescription: '',
    })),
    products: products.map(product => ({
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      shortDescription: '',
      category: product.category,
      jerseyType: product.jerseyType,
      season: product.season,
      status: 'active',
      visible: true,
      type: 'Football jersey',
      price: product.price,
      compareAtPrice: product.compareAtPrice,
      cost: null,
      teamId: product.teamSlug,
      brandId: product.brand,
      edition: product.variant,
      fit: '',
      material: '',
      care: '',
      media: product.images.map(key => ({ key, alt: product.name })),
      variants: product.variants.map(variant => ({
        id: variant.id,
        size: variant.size,
        sku: `${product.id.toUpperCase()}-${variant.size}`,
        barcode: '',
        price: variant.price ?? null,
        quantity: variant.inventory,
        threshold: 4,
        tracked: variant.inventory !== null,
        active: true,
      })),
      personalization: {
        ...defaultPersonalization,
        ...product.personalization,
        enabled: !!product.personalization,
      },
      tags: [],
      seoTitle: '',
      seoDescription: '',
      createdAt: product.createdAt,
      updatedAt: null,
      aliases: [],
      featured: product.featured,
    })),
  };
}

export function productLeague(product: ManagedProduct, data: Catalogue) {
  return data.teams.find(team => team.id === product.teamId)?.leagueId ?? '';
}

export function collectionProducts(collection: ManagedCollection, data: Catalogue) {
  if (collection.type === 'manual')
    return collection.productIds.flatMap(id => data.products.filter(product => product.id === id));
  if (!collection.conditions.length) return [];
  return data.products.filter(product => {
    const matches = (condition: Condition) => {
      const value = condition.value.toLowerCase();
      switch (condition.field) {
        case 'price':
          return condition.operator === 'at-least'
            ? product.price >= Number(value)
            : condition.operator === 'at-most'
              ? product.price <= Number(value)
              : product.price === Number(value);
        case 'brand':
          return product.brandId === condition.value;
        case 'team':
          return product.teamId === condition.value;
        case 'league':
          return productLeague(product, data) === condition.value;
        case 'tag':
          return product.tags.some(tag => tag.toLowerCase() === value);
        default:
          return product[condition.field].toLowerCase() === value;
      }
    };
    return collection.match === 'all'
      ? collection.conditions.every(matches)
      : collection.conditions.some(matches);
  });
}

export function inventory(product: ManagedProduct) {
  const active = product.variants.filter(variant => variant.active);
  const known = active.filter(variant => variant.tracked && variant.quantity !== null);
  const total = known.reduce((sum, variant) => sum + (variant.quantity ?? 0), 0);
  if (!known.length || known.length < active.length)
    return { status: 'unverified', label: 'Unverified stock', total };
  if (!total) return { status: 'out', label: 'Out of stock', total };
  if (known.some(variant => variant.quantity! <= variant.threshold))
    return { status: 'low', label: 'Low stock', total };
  return { status: 'available', label: 'Available', total };
}

export const isPublished = (product: ManagedProduct) =>
  product.status === 'active' && product.visible;

export function freshProduct(id: string): ManagedProduct {
  return {
    id,
    slug: '',
    name: '',
    description: '',
    shortDescription: '',
    category: 'club',
    jerseyType: 'home',
    season: '',
    status: 'draft',
    visible: true,
    type: 'Football jersey',
    price: 0,
    compareAtPrice: null,
    cost: null,
    teamId: '',
    brandId: '',
    edition: '',
    fit: '',
    material: '',
    care: '',
    media: [],
    variants: [],
    personalization: { ...defaultPersonalization },
    tags: [],
    seoTitle: '',
    seoDescription: '',
    createdAt: null,
    updatedAt: null,
    aliases: [],
  };
}
