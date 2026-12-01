import type { Product } from '@jerseytz/contracts';
import { collectionProducts, isPublished, type Catalogue, type Media } from './model.ts';
import { variantInventoryRow, type InventoryState } from '../inventory/model.ts';

export function mediaUrl(media: Media) {
  return media.key.startsWith('/') ? media.key : `/catalogue-media/${media.key}`;
}

export function publishedCatalogue(
  data: Catalogue,
  inventoryState?: InventoryState,
  personalizationPolicy?: {
    enabled: boolean;
    maxNameLength: number;
    minNumber: number;
    maxNumber: number;
  },
) {
  const behavior = inventoryState?.settings.outOfStockBehavior ?? 'show-disabled';
  const requireInit = inventoryState?.settings.unverifiedBehavior === 'require-initialization';

  const products: Product[] = data.products.filter(isPublished).flatMap(record => {
    const team = data.teams.find(item => item.id === record.teamId);
    const brand = data.brands.find(item => item.id === record.brandId);
    const league = data.leagues.find(item => item.id === team?.leagueId);
    const rawVariants = record.variants
      .filter(variant => variant.active)
      .map(variant => {
        let stock: number | null = variant.tracked ? variant.quantity : null;
        if (inventoryState) {
          const row = variantInventoryRow(data, inventoryState, record, variant);
          if (row.tracked && row.verified) {
            stock = row.config.policy === 'allow-backorder' ? null : row.available;
          } else if (requireInit) {
            stock = 0;
          } else {
            stock = null;
          }
        }
        return {
          id: variant.id,
          size: variant.size,
          inventory: stock,
          ...(variant.price !== null ? { price: variant.price } : {}),
        };
      });

    if (
      behavior === 'hide-products' &&
      rawVariants.length > 0 &&
      rawVariants.every(v => v.inventory === 0)
    ) {
      return [];
    }
    const variants =
      behavior === 'hide-variants' ? rawVariants.filter(v => v.inventory !== 0) : rawVariants;

    return [
      {
        id: record.id,
        slug: record.slug,
        name: record.name,
        description: record.description,
        shortDescription: record.shortDescription,
        seoTitle: record.seoTitle,
        seoDescription: record.seoDescription,
        brandLabel: brand?.name,
        leagueLabel: league?.name,
        editionLabel: record.edition,
        fit: record.fit,
        category: record.category,
        jerseyType: record.jerseyType,
        season: record.season,
        createdAt: record.createdAt,
        club: team?.type === 'club' ? team.name : null,
        teamSlug: team?.slug ?? '',
        country: team?.country ?? '',
        brand: brand?.slug ?? '',
        league: league?.slug ?? null,
        variant: record.edition,
        price: record.price,
        compareAtPrice: record.compareAtPrice,
        currency: 'TZS',
        images: record.media.map(mediaUrl),
        gallery: record.media.map((media, index) => ({
          src: mediaUrl(media),
          alt: media.alt,
          view: index === 0 ? 'Front' : index === 1 ? 'Back' : 'Side',
        })),
        availableSizes: variants
          .filter(variant => variant.inventory !== 0)
          .map(variant => variant.size),
        variants,
        inventory: null,
        featured: record.featured ?? false,
        materialAndCare: [record.material, record.care].filter(Boolean).join(' · ') || undefined,
        personalization:
          record.personalization.enabled &&
          (personalizationPolicy ? personalizationPolicy.enabled : true)
            ? {
                ...record.personalization,
                ...(personalizationPolicy
                  ? {
                      maxNameLength: Math.min(
                        record.personalization.maxNameLength,
                        personalizationPolicy.maxNameLength,
                      ),
                      minNumber: Math.max(
                        record.personalization.minNumber,
                        personalizationPolicy.minNumber,
                      ),
                      maxNumber: Math.min(
                        record.personalization.maxNumber,
                        personalizationPolicy.maxNumber,
                      ),
                    }
                  : {}),
              }
            : undefined,
      },
    ];
  });
  const publishedIds = new Set(products.map(product => product.id));
  const collections = data.collections
    .filter(
      collection =>
        collection.visible &&
        (collection.status === 'active' ||
          (collection.comingSoon && collection.status === 'draft')),
    )
    .sort((a, b) => a.order - b.order)
    .map(collection => ({
      id: collection.id,
      slug: collection.slug,
      name: collection.name,
      description: collection.description,
      cover: collection.image ? mediaUrl(collection.image) : undefined,
      title: collection.seoTitle,
      meta: collection.seoDescription,
      productIds: collectionProducts(collection, data)
        .filter(product => publishedIds.has(product.id))
        .map(product => product.id),
      href:
        collection.status === 'active'
          ? (!collection.updatedAt && collection.landing) || `/shop/collection/${collection.slug}`
          : undefined,
    }));
  return {
    revision: data.revision,
    products,
    collections,
    leagues: data.leagues
      .filter(league => league.status === 'active')
      .sort((a, b) => a.order - b.order)
      .map(league => [league.slug, league.name] as const),
    brands: data.brands
      .filter(brand => brand.status === 'active')
      .sort((a, b) => a.order - b.order)
      .map(brand => ({
        slug: brand.slug,
        name: brand.name,
        image: brand.image ? mediaUrl(brand.image) : undefined,
        visible: brand.visible,
      })),
    teams: data.teams
      .filter(team => team.status === 'active')
      .map(team => ({
        slug: team.slug,
        image: team.image ? mediaUrl(team.image) : undefined,
      })),
    aliases: Object.fromEntries(
      data.products
        .filter(isPublished)
        .flatMap(product => product.aliases.map(alias => [alias, product.slug])),
    ),
  };
}

export type PublishedCatalogue = ReturnType<typeof publishedCatalogue>;
