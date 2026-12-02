import type { ResolvedAuthenticatedStaff } from '../../sessions/staff-session.service.js';
import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  currency,
  type Category,
  type JerseyType,
  type Product,
  type PublishedCatalogue,
  type Size,
} from '@jerseytz/contracts';
import {
  computeAvailableStock,
  deriveInventoryStockStatus,
  mediaUrl,
  orderLimit,
  resolveEffectiveLowStockThreshold,
  resolveVariantCommercialPricing,
} from '@jerseytz/domain';
import { ApplicationException } from '../../../common/exceptions/application.exception.js';
import { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import { PersonalizationService } from '../../personalization/personalization.service.js';
import type { PublicProductsQueryDto, PublicSearchQueryDto } from '../dto/catalogue.dto.js';
import { CollectionsService } from './collections.service.js';

@Injectable()
export class PublicCatalogueService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PersonalizationService) private readonly personalization: PersonalizationService,
    @Inject(CollectionsService) private readonly collections: CollectionsService,
  ) {}

  private async getStoreInventoryPolicy() {
    const policy = await this.prisma.inventoryStorePolicy.findUnique({
      where: { id: 'default' },
    });
    return {
      outOfStockBehavior: policy?.outOfStockBehavior ?? 'show-disabled',
      defaultLowStockThreshold: policy?.defaultLowStockThreshold ?? 4,
    };
  }

  private async loadPublishedProductsRaw() {
    return this.prisma.product.findMany({
      where: {
        status: 'active',
        visible: true,
      },
      include: {
        brand: {
          select: { id: true, slug: true, name: true, status: true, visible: true },
        },
        team: {
          select: {
            id: true,
            slug: true,
            name: true,
            type: true,
            country: true,
            status: true,
            primaryLeagueId: true,
            primaryLeague: { select: { id: true, slug: true, name: true, status: true } },
            competitions: {
              include: { league: { select: { id: true, slug: true, name: true, status: true } } },
            },
          },
        },
        media: {
          where: {
            mediaAsset: { status: 'ready', archivedAt: null },
          },
          orderBy: { position: 'asc' },
        },
        variants: {
          where: { active: true },
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
          include: {
            balances: {
              where: {
                verified: true,
                location: { active: true, fulfillmentEligible: true },
              },
            },
          },
        },
        personalization: true,
      },
      orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
    });
  }

  private projectPublicProduct(
    row: Awaited<ReturnType<PublicCatalogueService['loadPublishedProductsRaw']>>[number],
    policy: { outOfStockBehavior: string },
  ): (Product & { _leagueSlugs: string[]; _tags: string[] }) | null {
    const rawVariants = row.variants.map(v => {
      const resolvedPricing = resolveVariantCommercialPricing({
        productPriceTzs: row.basePriceTzs,
        productCompareAtPriceTzs: row.compareAtPriceTzs,
        productCostPriceTzs: null,
        variantPriceOverrideTzs: v.priceOverrideTzs,
        variantCompareAtPriceOverrideTzs: v.compareAtPriceOverrideTzs,
        canViewCost: false,
      });

      let customerInventory: number | null;
      if (v.tracked && v.balances.length > 0) {
        const totalAvail = v.balances.reduce(
          (sum, b) => sum + computeAvailableStock(b.onHand, b.reserved, b.unavailable),
          0,
        );
        // Cap exposed customer availability at orderLimit (10) so exact warehouse counts remain private
        customerInventory =
          v.stockPolicy === 'allow-backorder' ? null : Math.min(orderLimit, totalAvail);
      } else {
        customerInventory = 0;
      }

      return {
        id: v.id,
        size: v.size as Size,
        inventory: customerInventory,
        ...(resolvedPricing.sellingPriceTzs !== row.basePriceTzs
          ? { price: resolvedPricing.sellingPriceTzs }
          : {}),
      };
    });

    if (
      policy.outOfStockBehavior === 'hide-products' &&
      rawVariants.length > 0 &&
      rawVariants.every(v => v.inventory === 0)
    ) {
      return null;
    }

    const variants =
      policy.outOfStockBehavior === 'hide-variants'
        ? rawVariants.filter(v => v.inventory !== 0)
        : rawVariants;

    const leagueSlugs = [
      ...new Set(
        [
          row.team?.primaryLeague?.status === 'active' ? row.team.primaryLeague.slug : null,
          ...(row.team?.competitions
            .filter(c => c.league.status === 'active')
            .map(c => c.league.slug) ?? []),
        ].filter((s): s is string => Boolean(s)),
      ),
    ];

    const primaryLeague =
      row.team?.primaryLeague?.status === 'active'
        ? row.team.primaryLeague
        : (row.team?.competitions.find(c => c.league.status === 'active')?.league ?? null);

    const images = row.media.map(m => this.productImageUrl(m.mediaKey, 'card'));
    const gallery = row.media.map((m, idx) => ({
      src: this.productImageUrl(m.mediaKey, 'detail'),
      alt: m.altText || row.name,
      view: (m.viewType || (idx === 0 ? 'Front' : idx === 1 ? 'Back' : 'Side')) as
        'Front' | 'Back' | 'Side' | 'Crest' | 'Fabric' | 'Lifestyle',
    }));

    const compareAtPrice =
      row.compareAtPriceTzs !== null && row.compareAtPriceTzs > row.basePriceTzs
        ? row.compareAtPriceTzs
        : null;

    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      ...(row.shortDescription ? { shortDescription: row.shortDescription } : {}),
      ...(row.seoTitle ? { seoTitle: row.seoTitle } : {}),
      ...(row.seoDescription ? { seoDescription: row.seoDescription } : {}),
      brandLabel: row.brand?.name,
      ...(primaryLeague ? { leagueLabel: primaryLeague.name } : {}),
      editionLabel: row.edition,
      ...(row.fit ? { fit: row.fit } : {}),
      category: row.category as Category,
      club: row.team?.type === 'club' ? row.team.name : null,
      teamSlug: row.team?.slug ?? '',
      country: row.team?.country || row.country || '',
      league: primaryLeague?.slug ?? null,
      brand: row.brand?.slug ?? '',
      season: row.seasonLabel,
      jerseyType: row.jerseyType as JerseyType,
      variant: row.edition,
      price: row.basePriceTzs,
      compareAtPrice,
      currency,
      images,
      gallery,
      availableSizes: variants.filter(v => v.inventory !== 0).map(v => v.size),
      variants,
      personalization: this.personalization.toPublicPersonalizationConfig(row.personalization),
      materialAndCare: [row.material, row.care].filter(Boolean).join(' · ') || undefined,
      inventory: null,
      featured: row.featured,
      createdAt: row.createdAt.toISOString(),
      _leagueSlugs: leagueSlugs,
      _tags: row.tags,
    };
  }

  private productImageUrl(key: string, variant: 'card' | 'detail') {
    const url = mediaUrl({ key });
    return url.startsWith('/catalogue-media/') ? `${url}?variant=${variant}` : url;
  }

  private stripInternalFields(
    item: Product & { _leagueSlugs: string[]; _tags: string[] },
  ): Product {
    const { _leagueSlugs: _l, _tags: _t, ...publicProduct } = item;
    return publicProduct;
  }

  private async scoreSearchProductIds(queryText: string): Promise<Map<string, number>> {
    const trimmed = queryText.trim();
    if (!trimmed) return new Map();

    // PostgreSQL indexed full-text + pg_trgm similarity across product, team, brand, league & tags
    const rows = await this.prisma.$queryRaw<Array<{ id: string; score: number }>>(Prisma.sql`
      SELECT
        p."id" AS id,
        (
          ts_rank(
            to_tsvector(
              'simple',
              coalesce(p."name", '') || ' ' ||
              coalesce(p."slug", '') || ' ' ||
              coalesce(p."season_label", '') || ' ' ||
              coalesce(p."edition", '') || ' ' ||
              coalesce(p."country", '') || ' ' ||
              coalesce(t."name", '') || ' ' ||
              coalesce(b."name", '') || ' ' ||
              coalesce(l."name", '') || ' ' ||
              array_to_string(p."tags", ' ')
            ),
            plainto_tsquery('simple', ${trimmed})
          ) * 4.0
          + GREATEST(
            word_similarity(${trimmed}, p."name"),
            word_similarity(${trimmed}, coalesce(t."name", '')),
            word_similarity(${trimmed}, coalesce(b."name", '')),
            word_similarity(${trimmed}, coalesce(l."name", '')),
            word_similarity(${trimmed}, coalesce(p."season_label", ''))
          )
          + CASE WHEN p."name" ILIKE ${`%${trimmed}%`} THEN 1.5 ELSE 0 END
          + CASE WHEN coalesce(t."name", '') ILIKE ${`%${trimmed}%`} THEN 1.2 ELSE 0 END
          + CASE WHEN coalesce(b."name", '') ILIKE ${`%${trimmed}%`} THEN 1.0 ELSE 0 END
        )::float8 AS score
      FROM "products" p
      LEFT JOIN "teams" t ON t."id" = p."team_id"
      LEFT JOIN "brands" b ON b."id" = p."brand_id"
      LEFT JOIN "leagues" l ON l."id" = t."primary_league_id"
      WHERE p."status" = 'active'
        AND p."visible" = true
        AND (
          to_tsvector(
            'simple',
            coalesce(p."name", '') || ' ' ||
            coalesce(p."slug", '') || ' ' ||
            coalesce(p."season_label", '') || ' ' ||
            coalesce(p."edition", '') || ' ' ||
            coalesce(p."country", '') || ' ' ||
            coalesce(t."name", '') || ' ' ||
            coalesce(b."name", '') || ' ' ||
            coalesce(l."name", '') || ' ' ||
            array_to_string(p."tags", ' ')
          ) @@ plainto_tsquery('simple', ${trimmed})
          OR word_similarity(${trimmed}, p."name") >= 0.28
          OR word_similarity(${trimmed}, coalesce(t."name", '')) >= 0.32
          OR word_similarity(${trimmed}, coalesce(b."name", '')) >= 0.35
          OR word_similarity(${trimmed}, coalesce(l."name", '')) >= 0.35
          OR p."name" ILIKE ${`%${trimmed}%`}
          OR p."slug" ILIKE ${`%${trimmed}%`}
          OR p."season_label" ILIKE ${`%${trimmed}%`}
          OR coalesce(t."name", '') ILIKE ${`%${trimmed}%`}
          OR coalesce(b."name", '') ILIKE ${`%${trimmed}%`}
          OR coalesce(l."name", '') ILIKE ${`%${trimmed}%`}
        )
      ORDER BY score DESC, p."id" ASC
      LIMIT 200
    `);

    return new Map(rows.map(r => [r.id, Number(r.score)]));
  }

  async listPublicProducts(query: PublicProductsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.limit ?? 24;
    const [policy, rawRows] = await Promise.all([
      this.getStoreInventoryPolicy(),
      this.loadPublishedProductsRaw(),
    ]);

    const projected = rawRows
      .map(row => this.projectPublicProduct(row, policy))
      .filter((p): p is Product & { _leagueSlugs: string[]; _tags: string[] } => p !== null);

    let collectionAllowedIds: Set<string> | null = null;
    if (query.collection) {
      const colSlug = query.collection.trim().toLowerCase();
      const col = await this.prisma.collection.findFirst({
        where: {
          OR: [{ slug: colSlug }, { id: colSlug }],
          status: 'active',
          visible: true,
        },
        include: {
          products: { orderBy: { position: 'asc' } },
          rules: { orderBy: { position: 'asc' } },
        },
      });
      if (!col) {
        return { items: [], total: 0, page, pageSize };
      }
      const evaluable = await this.collections.loadEvaluableProducts(true);
      const ids = await this.collections.resolveCollectionProductIds(col, evaluable);
      collectionAllowedIds = new Set(ids);
    }

    const searchScores = query.q?.trim() ? await this.scoreSearchProductIds(query.q) : null;

    const filtered = projected.filter(item => {
      if (collectionAllowedIds && !collectionAllowedIds.has(item.id)) return false;
      if (searchScores && !searchScores.has(item.id)) return false;
      if (query.team && item.teamSlug.toLowerCase() !== query.team.toLowerCase()) return false;
      if (
        query.league &&
        !item._leagueSlugs.some(slug => slug.toLowerCase() === query.league!.toLowerCase())
      ) {
        return false;
      }
      if (query.brand && item.brand.toLowerCase() !== query.brand.toLowerCase()) return false;
      if (query.season && item.season.toLowerCase() !== query.season.toLowerCase()) return false;
      if (query.category && item.category !== query.category) return false;
      if (query.jerseyType && item.jerseyType !== query.jerseyType) return false;
      if (
        query.edition &&
        !item.variant.toLowerCase().includes(query.edition.trim().toLowerCase())
      ) {
        return false;
      }
      if (query.size && !item.availableSizes.includes(query.size)) return false;
      if (query.minPrice !== undefined && item.price < query.minPrice) return false;
      if (query.maxPrice !== undefined && item.price > query.maxPrice) return false;
      if (query.inStock === 'true' && item.availableSizes.length === 0) return false;
      return true;
    });

    const sortMode = query.sort ?? (searchScores ? 'relevance' : 'featured');
    filtered.sort((a, b) => {
      if (sortMode === 'relevance' && searchScores) {
        const diff = (searchScores.get(b.id) ?? 0) - (searchScores.get(a.id) ?? 0);
        if (diff !== 0) return diff;
      } else if (sortMode === 'price_asc') {
        if (a.price !== b.price) return a.price - b.price;
      } else if (sortMode === 'price_desc') {
        if (a.price !== b.price) return b.price - a.price;
      } else if (sortMode === 'newest') {
        const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
        const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
        if (tb !== ta) return tb - ta;
      } else {
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    });

    const start = (page - 1) * pageSize;
    const paged = filtered
      .slice(start, start + pageSize)
      .map(item => this.stripInternalFields(item));

    return {
      items: paged,
      total: filtered.length,
      page,
      pageSize,
    };
  }

  async getPublicProductBySlug(slugRaw: string): Promise<{
    redirectToSlug?: string;
    product?: Product;
    relatedProducts?: Product[];
  }> {
    const slug = slugRaw.trim().toLowerCase();
    const [policy, allRaw] = await Promise.all([
      this.getStoreInventoryPolicy(),
      this.loadPublishedProductsRaw(),
    ]);

    const allProjected = allRaw
      .map(row => this.projectPublicProduct(row, policy))
      .filter((p): p is Product & { _leagueSlugs: string[]; _tags: string[] } => p !== null);

    const direct = allProjected.find(p => p.slug.toLowerCase() === slug);
    if (!direct) {
      const redirect = await this.prisma.productSlugRedirect.findUnique({
        where: { slug },
        include: { product: { select: { slug: true, status: true, visible: true } } },
      });
      if (redirect && redirect.product.status === 'active' && redirect.product.visible) {
        return { redirectToSlug: redirect.product.slug };
      }
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'PRODUCT_NOT_FOUND',
        message: 'Requested jersey is not available.',
      });
    }

    const cleanProduct = this.stripInternalFields(direct);
    const related = allProjected
      .filter(item => item.id !== direct.id && item.category === direct.category)
      .sort((a, b) => {
        const score = (cand: typeof a) =>
          (direct.club && cand.club === direct.club ? 16 : 0) +
          (direct.league && cand.league === direct.league ? 8 : 0) +
          (cand.brand === direct.brand ? 2 : 0);
        return (
          score(b) - score(a) ||
          Math.abs(a.price - direct.price) - Math.abs(b.price - direct.price) ||
          a.id.localeCompare(b.id)
        );
      })
      .slice(0, 4)
      .map(item => this.stripInternalFields(item));

    return {
      product: cleanProduct,
      relatedProducts: related,
    };
  }

  async searchPublicCatalogue(query: PublicSearchQueryDto) {
    const q = query.q.trim();
    if (!q) {
      return {
        query: '',
        items: [],
        suggestions: [],
        total: 0,
      };
    }

    const listing = await this.listPublicProducts({
      q,
      page: query.page ?? 1,
      limit: query.limit ?? 12,
      sort: 'relevance',
    });

    // Build strictly verified suggestions from actual matching published products & taxonomy
    const suggestions: Array<{
      type: 'product' | 'team' | 'league' | 'brand';
      label: string;
      href: string;
    }> = [];
    const seenHrefs = new Set<string>();
    for (const p of listing.items.slice(0, 5)) {
      const href = `/products/${p.slug}`;
      if (!seenHrefs.has(href)) {
        seenHrefs.add(href);
        suggestions.push({ type: 'product', label: `${p.name} · ${p.season}`, href });
      }
      if (p.club && p.teamSlug) {
        const teamHref = `/shop/club-jerseys/${p.teamSlug}`;
        if (!seenHrefs.has(teamHref)) {
          seenHrefs.add(teamHref);
          suggestions.push({ type: 'team', label: p.club, href: teamHref });
        }
      }
    }

    return {
      query: q,
      items: listing.items,
      suggestions: suggestions.slice(0, 6),
      total: listing.total,
    };
  }

  async getPublicFilters() {
    const [policy, rawRows, activeLeagues, activeBrands] = await Promise.all([
      this.getStoreInventoryPolicy(),
      this.loadPublishedProductsRaw(),
      this.prisma.league.findMany({
        where: { status: 'active' },
        orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.brand.findMany({
        where: { status: 'active', visible: true },
        orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      }),
    ]);

    const published = rawRows
      .map(row => this.projectPublicProduct(row, policy))
      .filter((p): p is Product & { _leagueSlugs: string[]; _tags: string[] } => p !== null);

    const countBy = (fn: (p: (typeof published)[number]) => string | readonly string[] | null) => {
      const counts = new Map<string, number>();
      for (const item of published) {
        const val = fn(item);
        if (!val) continue;
        const list = typeof val === 'string' ? [val] : val;
        for (const k of list) {
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
      }
      return counts;
    };

    const leagueCounts = countBy(p => p._leagueSlugs);
    const brandCounts = countBy(p => p.brand);
    const seasonCounts = countBy(p => p.season);
    const sizeCounts = countBy(p => p.availableSizes);
    const categoryCounts = countBy(p => p.category);

    const prices = published.map(p => p.price);
    return {
      totalPublishedProducts: published.length,
      categories: [...categoryCounts.entries()].map(([slug, count]) => ({ slug, count })),
      leagues: activeLeagues.map(l => ({
        slug: l.slug,
        name: l.name,
        country: l.country,
        count: leagueCounts.get(l.slug) ?? 0,
      })),
      brands: activeBrands.map(b => ({
        slug: b.slug,
        name: b.name,
        count: brandCounts.get(b.slug) ?? 0,
      })),
      seasons: [...seasonCounts.entries()]
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([label, count]) => ({ label, count })),
      sizes: [...sizeCounts.entries()].map(([size, count]) => ({ size, count })),
      priceRange: {
        minTzs: prices.length > 0 ? Math.min(...prices) : 0,
        maxTzs: prices.length > 0 ? Math.max(...prices) : 0,
        currency: 'TZS',
      },
    };
  }

  async listPublicTeams() {
    const rows = await this.prisma.team.findMany({
      where: { status: 'active' },
      orderBy: [{ featured: 'desc' }, { name: 'asc' }],
      include: {
        primaryLeague: { select: { slug: true, name: true, status: true } },
        competitions: {
          include: { league: { select: { slug: true, name: true, status: true } } },
        },
      },
    });
    return rows.map(t => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      shortName: t.shortName,
      type: t.type,
      country: t.country,
      featured: t.featured,
      image: t.crestKey ? mediaUrl({ key: t.crestKey }) : undefined,
      leagues: [
        ...new Map([
          ...(t.primaryLeague?.status === 'active'
            ? [[t.primaryLeague.slug, t.primaryLeague.name] as const]
            : []),
          ...t.competitions
            .filter(c => c.league.status === 'active')
            .map(c => [c.league.slug, c.league.name] as const),
        ]).entries(),
      ].map(([slug, name]) => ({ slug, name })),
    }));
  }

  async getPublicTeamBySlug(slug: string) {
    const all = await this.listPublicTeams();
    const found = all.find(t => t.slug.toLowerCase() === slug.trim().toLowerCase());
    if (!found) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'TEAM_NOT_FOUND',
        message: 'Team not found.',
      });
    }
    const products = await this.listPublicProducts({ team: found.slug, page: 1, limit: 48 });
    return { ...found, products: products.items };
  }

  async listPublicLeagues() {
    const rows = await this.prisma.league.findMany({
      where: { status: 'active' },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map(l => ({
      id: l.id,
      slug: l.slug,
      name: l.name,
      country: l.country,
      competitionType: l.competitionType,
      description: l.description,
      image: l.logoKey ? mediaUrl({ key: l.logoKey }) : undefined,
    }));
  }

  async getPublicLeagueBySlug(slug: string) {
    const row = await this.prisma.league.findFirst({
      where: { slug: slug.trim().toLowerCase(), status: 'active' },
    });
    if (!row) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'LEAGUE_NOT_FOUND',
        message: 'League not found.',
      });
    }
    const products = await this.listPublicProducts({ league: row.slug, page: 1, limit: 48 });
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      country: row.country,
      competitionType: row.competitionType,
      description: row.description,
      image: row.logoKey ? mediaUrl({ key: row.logoKey }) : undefined,
      products: products.items,
    };
  }

  async listPublicBrands() {
    const rows = await this.prisma.brand.findMany({
      where: { status: 'active', visible: true },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map(b => ({
      id: b.id,
      slug: b.slug,
      name: b.name,
      description: b.description,
      featured: b.featured,
      visible: b.visible,
      image: b.logoKey ? mediaUrl({ key: b.logoKey }) : undefined,
    }));
  }

  async getPublicBrandBySlug(slug: string) {
    const row = await this.prisma.brand.findFirst({
      where: { slug: slug.trim().toLowerCase(), status: 'active', visible: true },
    });
    if (!row) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'BRAND_NOT_FOUND',
        message: 'Brand not found.',
      });
    }
    const products = await this.listPublicProducts({ brand: row.slug, page: 1, limit: 48 });
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      featured: row.featured,
      image: row.logoKey ? mediaUrl({ key: row.logoKey }) : undefined,
      products: products.items,
    };
  }

  async listPublicCollections() {
    const [rows, evaluable] = await Promise.all([
      this.prisma.collection.findMany({
        where: { status: 'active', visible: true },
        orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
        include: {
          products: { orderBy: { position: 'asc' } },
          rules: { orderBy: { position: 'asc' } },
        },
      }),
      this.collections.loadEvaluableProducts(true),
    ]);

    return Promise.all(
      rows.map(async col => {
        const productIds = await this.collections.resolveCollectionProductIds(col, evaluable);
        return {
          id: col.id,
          slug: col.slug,
          name: col.name,
          description: col.description,
          cover: col.coverKey ? mediaUrl({ key: col.coverKey }) : undefined,
          title: col.seoTitle,
          meta: col.seoDescription,
          productIds,
          href: col.landingPath || `/shop/collection/${col.slug}`,
        };
      }),
    );
  }

  async getPublicCollectionBySlug(slug: string) {
    const row = await this.prisma.collection.findFirst({
      where: { slug: slug.trim().toLowerCase(), status: 'active', visible: true },
      include: {
        products: { orderBy: { position: 'asc' } },
        rules: { orderBy: { position: 'asc' } },
      },
    });
    if (!row) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'COLLECTION_NOT_FOUND',
        message: 'Collection not found or not published.',
      });
    }
    const evaluable = await this.collections.loadEvaluableProducts(true);
    const productIds = await this.collections.resolveCollectionProductIds(row, evaluable);
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      cover: row.coverKey ? mediaUrl({ key: row.coverKey }) : undefined,
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      productIds,
      href: row.landingPath || `/shop/collection/${row.slug}`,
    };
  }

  async getPublicCollectionProducts(slug: string, query: PublicProductsQueryDto) {
    const col = await this.getPublicCollectionBySlug(slug);
    return this.listPublicProducts({
      ...query,
      collection: col.slug,
    });
  }

  async getSitemapEntries() {
    const [products, collections, leagues, brands] = await Promise.all([
      this.prisma.product.findMany({
        where: { status: 'active', visible: true },
        select: { slug: true, updatedAt: true },
        orderBy: { slug: 'asc' },
      }),
      this.prisma.collection.findMany({
        where: { status: 'active', visible: true },
        select: { slug: true, landingPath: true, updatedAt: true },
        orderBy: { displayOrder: 'asc' },
      }),
      this.prisma.league.findMany({
        where: { status: 'active' },
        select: { slug: true, updatedAt: true },
        orderBy: { displayOrder: 'asc' },
      }),
      this.prisma.brand.findMany({
        where: { status: 'active', visible: true },
        select: { slug: true, updatedAt: true },
        orderBy: { displayOrder: 'asc' },
      }),
    ]);

    return {
      products: products.map(p => ({ slug: p.slug, updatedAt: p.updatedAt.toISOString() })),
      collections: collections.map(c => ({
        slug: c.slug,
        href: c.landingPath || `/shop/collection/${c.slug}`,
        updatedAt: c.updatedAt.toISOString(),
      })),
      leagues: leagues.map(l => ({ slug: l.slug, updatedAt: l.updatedAt.toISOString() })),
      brands: brands.map(b => ({ slug: b.slug, updatedAt: b.updatedAt.toISOString() })),
    };
  }

  async getStorefrontBundle(): Promise<PublishedCatalogue> {
    const [policy, rawProducts, leagues, brands, teams, redirects, collections, evaluable] =
      await Promise.all([
        this.getStoreInventoryPolicy(),
        this.loadPublishedProductsRaw(),
        this.prisma.league.findMany({
          where: { status: 'active' },
          orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
        }),
        this.prisma.brand.findMany({
          where: { status: 'active' },
          orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
        }),
        this.prisma.team.findMany({
          where: { status: 'active' },
        }),
        this.prisma.productSlugRedirect.findMany({
          where: { product: { status: 'active', visible: true } },
          include: { product: { select: { slug: true } } },
        }),
        this.prisma.collection.findMany({
          where: {
            visible: true,
            status: 'active',
          },
          orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
          include: {
            products: { orderBy: { position: 'asc' } },
            rules: { orderBy: { position: 'asc' } },
          },
        }),
        this.collections.loadEvaluableProducts(true),
      ]);

    const products = rawProducts
      .map(r => this.projectPublicProduct(r, policy))
      .filter((p): p is Product & { _leagueSlugs: string[]; _tags: string[] } => p !== null)
      .map(p => this.stripInternalFields(p));

    const collectionSummaries = await Promise.all(
      collections.map(async c => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        cover: c.coverKey ? mediaUrl({ key: c.coverKey }) : undefined,
        title: c.seoTitle,
        meta: c.seoDescription,
        productIds: await this.collections.resolveCollectionProductIds(c, evaluable),
        href: c.landingPath || `/shop/collection/${c.slug}`,
      })),
    );

    const snapshot = {
      products,
      collections: collectionSummaries,
      leagues: leagues.map(l => [l.slug, l.name] as const),
      brands: brands.map(b => ({
        slug: b.slug,
        name: b.name,
        image: b.logoKey ? mediaUrl({ key: b.logoKey }) : undefined,
        visible: b.visible,
      })),
      teams: teams.map(t => ({
        slug: t.slug,
        image: t.crestKey ? mediaUrl({ key: t.crestKey }) : undefined,
      })),
      aliases: Object.fromEntries(redirects.map(r => [r.slug, r.product.slug])),
    };
    const revision =
      createHash('sha256').update(JSON.stringify(snapshot)).digest().readUIntBE(0, 6) || 1;
    return { revision, ...snapshot };
  }

  async getAdminOverviewMetrics(staff: ResolvedAuthenticatedStaff['staff']) {
    const locations =
      staff.locationScopeMode === 'all'
        ? {}
        : {
            code: { in: staff.locationScopeMode === 'none' ? [] : staff.assignedLocationCodes },
          };
    const [
      policy,
      publishedProducts,
      draftProducts,
      archivedProducts,
      variants,
      recentMovements,
      pendingStockCounts,
      activeTransfers,
    ] = await Promise.all([
      this.getStoreInventoryPolicy(),
      this.prisma.product.count({ where: { status: 'active' } }),
      this.prisma.product.count({ where: { status: 'draft' } }),
      this.prisma.product.count({ where: { status: 'archived' } }),
      this.prisma.productVariant.findMany({
        where: { active: true, product: { status: { not: 'archived' } } },
        include: {
          balances: { where: { location: { active: true, ...locations } } },
        },
      }),
      this.prisma.inventoryMovement.findMany({
        where: { location: locations },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          variant: { include: { product: { select: { id: true, name: true } } } },
          location: { select: { id: true, name: true } },
        },
      }),
      this.prisma.stockCount.count({
        where: {
          status: { in: ['draft', 'in_progress', 'ready_for_review'] },
          location: locations,
        },
      }),
      this.prisma.inventoryTransferItem.findMany({
        where: {
          transfer: {
            status: { in: ['in_transit', 'partially_received'] },
            sourceLocation: locations,
            destinationLocation: locations,
          },
        },
      }),
    ]);

    let verifiedAvailableStock = 0;
    let lowStockVariants = 0;
    let outOfStockVariants = 0;
    let unverifiedVariants = 0;

    for (const v of variants) {
      const verifiedBalances = v.balances.filter(b => b.verified);
      const hasVerified = verifiedBalances.length > 0;
      const available = verifiedBalances.reduce(
        (sum, b) => sum + computeAvailableStock(b.onHand, b.reserved, b.unavailable),
        0,
      );
      if (v.tracked && hasVerified) {
        verifiedAvailableStock += available;
      }
      const threshold = resolveEffectiveLowStockThreshold(
        policy.defaultLowStockThreshold,
        v.lowStockThreshold,
      );
      const status = deriveInventoryStockStatus({
        tracked: v.tracked,
        hasVerifiedBalance: hasVerified,
        available,
        effectiveThreshold: threshold,
      });
      if (status === 'low-stock') lowStockVariants += 1;
      else if (status === 'out-of-stock') outOfStockVariants += 1;
      else if (status === 'unverified') unverifiedVariants += 1;
    }

    const inTransitUnits = activeTransfers.reduce(
      (sum, item) => sum + Math.max(0, item.dispatchedQty - item.receivedQty),
      0,
    );

    return {
      publishedProducts,
      draftProducts,
      archivedProducts,
      activeVariants: variants.length,
      verifiedAvailableStock,
      lowStockVariants,
      outOfStockVariants,
      unverifiedVariants,
      pendingStockCounts,
      inTransitUnits,
      recentStockMovements: recentMovements.map(m => ({
        id: m.id,
        reference: m.reference,
        createdAt: m.createdAt.toISOString(),
        productName: m.variant.product.name,
        size: m.variant.size,
        sku: m.variant.sku,
        locationName: m.location.name,
        movementType: m.movementType,
        delta: m.delta,
        newAvailable: m.newAvailable,
        actorLabel: m.actorLabel,
      })),
    };
  }
}
