import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  computeAvailableStock,
  evaluateCollectionRules,
  isValidCatalogueSlug,
  normalizeCatalogueSlug,
  validateCollectionRule,
  type EvaluableCollectionProduct,
  type ValidatedCollectionRule,
} from '@jerseytz/domain';
import { ApplicationException } from '../../../common/exceptions/application.exception.js';
import type { ResolvedAuthenticatedStaff } from '../../sessions/staff-session.service.js';
import { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import { SecurityAuditService } from '../../security-audit/security-audit.service.js';
import type {
  AdminCatalogueQueryDto,
  CatalogueMediaRefDto,
  CollectionRuleInputDto,
  PreviewCollectionRulesDto,
  UpsertCollectionDto,
} from '../dto/catalogue.dto.js';

@Injectable()
export class CollectionsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  private async resolveCoverMedia(ref?: CatalogueMediaRefDto | null) {
    if (!ref || !ref.key?.trim()) {
      return { mediaId: null, key: null, alt: '' };
    }
    const cleanKey = ref.key.trim();
    const lookupPath = cleanKey.startsWith('/catalogue-media/')
      ? decodeURIComponent(cleanKey.slice('/catalogue-media/'.length))
      : cleanKey;

    const asset = await this.prisma.mediaAsset.findFirst({
      where: {
        status: 'ready',
        archivedAt: null,
        OR: [
          ...(ref.mediaAssetId ? [{ id: ref.mediaAssetId }] : []),
          { publicPath: lookupPath },
          { publicPath: cleanKey },
        ],
      },
      select: { id: true, altText: true },
    });
    return {
      mediaId: asset?.id ?? null,
      key: cleanKey,
      alt: (ref.alt ?? asset?.altText ?? '').trim(),
    };
  }

  private parseValidatedRules(rules?: CollectionRuleInputDto[]): ValidatedCollectionRule[] {
    const out: ValidatedCollectionRule[] = [];
    for (const raw of rules ?? []) {
      const checked = validateCollectionRule(raw);
      if (!checked.valid || !checked.normalized) {
        throw new ApplicationException({
          status: HttpStatus.BAD_REQUEST,
          code: 'INVALID_COLLECTION_RULE',
          message: checked.error ?? 'Invalid automated collection rule.',
        });
      }
      out.push(checked.normalized);
    }
    return out;
  }

  async loadEvaluableProducts(publishedOnly: boolean): Promise<EvaluableCollectionProduct[]> {
    const policy = await this.prisma.inventoryStorePolicy.findUnique({
      where: { id: 'default' },
    });
    const requireInit =
      (policy?.unverifiedBehavior ?? 'require-initialization') === 'require-initialization';

    const products = await this.prisma.product.findMany({
      where: publishedOnly ? { status: 'active', visible: true } : { status: { not: 'archived' } },
      include: {
        brand: { select: { id: true, slug: true } },
        team: {
          select: {
            id: true,
            slug: true,
            primaryLeagueId: true,
            competitions: { select: { leagueId: true } },
          },
        },
        variants: {
          where: { active: true },
          include: {
            balances: {
              where: { verified: true, location: { active: true, fulfillmentEligible: true } },
            },
          },
        },
      },
      orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
    });

    return products.map(p => {
      const leagueIds = [
        ...new Set([
          ...(p.team?.primaryLeagueId ? [p.team.primaryLeagueId] : []),
          ...(p.team?.competitions.map(c => c.leagueId) ?? []),
        ]),
      ];

      const isAvailableForPurchase = p.variants.some(v => {
        if (v.stockPolicy === 'allow-backorder') return true;
        if (!v.tracked) return !requireInit;
        if (v.balances.length === 0) return !requireInit;
        const totalAvail = v.balances.reduce(
          (sum, b) => sum + computeAvailableStock(b.onHand, b.reserved, b.unavailable),
          0,
        );
        return totalAvail > 0;
      });

      return {
        id: p.id,
        category: p.category,
        brandId: p.brandId,
        brandSlug: p.brand?.slug ?? null,
        teamId: p.teamId,
        teamSlug: p.team?.slug ?? null,
        leagueIds,
        season: p.seasonLabel,
        jerseyType: p.jerseyType,
        productType: p.productType,
        priceTzs: p.basePriceTzs,
        featured: p.featured,
        tags: p.tags,
        isAvailableForPurchase,
      };
    });
  }

  async resolveCollectionProductIds(
    collection: {
      type: 'manual' | 'automated';
      matchMode: 'all' | 'any';
      products: Array<{ productId: string; position: number }>;
      rules: Array<{ field: string; operator: string; value: string }>;
    },
    evaluableProducts: ReadonlyArray<EvaluableCollectionProduct>,
  ): Promise<string[]> {
    const eligibleSet = new Set(evaluableProducts.map(p => p.id));
    if (collection.type === 'manual') {
      return [...collection.products]
        .sort((a, b) => a.position - b.position)
        .map(link => link.productId)
        .filter(id => eligibleSet.has(id));
    }

    const validatedRules = collection.rules
      .map(r => validateCollectionRule(r))
      .filter(
        (r): r is { valid: true; normalized: ValidatedCollectionRule } => r.valid && !!r.normalized,
      )
      .map(r => r.normalized);

    return evaluateCollectionRules(evaluableProducts, collection.matchMode, validatedRules);
  }

  async previewRules(dto: PreviewCollectionRulesDto) {
    const validatedRules = this.parseValidatedRules(dto.conditions);
    const evaluable = await this.loadEvaluableProducts(false);
    const matchedIds = evaluateCollectionRules(evaluable, dto.match, validatedRules);
    return {
      matchedProductIds: matchedIds,
      count: matchedIds.length,
    };
  }

  async listCollections(query: AdminCatalogueQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.limit ?? 100;
    const search = query.q?.trim();
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { slug: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total, evaluable] = await Promise.all([
      this.prisma.collection.findMany({
        where,
        orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          products: { orderBy: { position: 'asc' } },
          rules: { orderBy: { position: 'asc' } },
        },
      }),
      this.prisma.collection.count({ where }),
      this.loadEvaluableProducts(false),
    ]);

    const items = await Promise.all(rows.map(row => this.formatCollection(row, evaluable)));
    return { items, total, page, pageSize };
  }

  async getCollection(id: string) {
    const [row, evaluable] = await Promise.all([
      this.prisma.collection.findUnique({
        where: { id },
        include: {
          products: { orderBy: { position: 'asc' } },
          rules: { orderBy: { position: 'asc' } },
        },
      }),
      this.loadEvaluableProducts(false),
    ]);
    if (!row) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'COLLECTION_NOT_FOUND',
        message: 'Collection not found.',
      });
    }
    return this.formatCollection(row, evaluable);
  }

  async createCollection(
    dto: UpsertCollectionDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const slug = normalizeCatalogueSlug(dto.slug?.trim() || dto.name);
    if (!isValidCatalogueSlug(slug)) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_SLUG',
        message: 'Valid collection slug is required.',
      });
    }
    const id = dto.id?.trim() || slug || randomUUID();
    const conflict = await this.prisma.collection.findFirst({
      where: { OR: [{ id }, { slug }] },
      select: { id: true },
    });
    if (conflict) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'COLLECTION_SLUG_CONFLICT',
        message: `A collection with slug "${slug}" already exists.`,
      });
    }

    const validatedRules = dto.type === 'automated' ? this.parseValidatedRules(dto.conditions) : [];
    if (dto.type === 'automated' && validatedRules.length === 0) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'COLLECTION_RULES_REQUIRED',
        message: 'Automated collections require at least one validated selection rule.',
      });
    }

    const cover = await this.resolveCoverMedia(dto.image);
    const status = dto.status ?? 'draft';
    const manualProductIds = [...new Set(dto.productIds ?? [])];

    const created = await this.prisma.executeTransaction(async tx => {
      const col = await tx.collection.create({
        data: {
          id,
          slug,
          name: dto.name.trim(),
          description: (dto.description ?? '').trim(),
          type: dto.type,
          matchMode: dto.match ?? 'all',
          status,
          visible: dto.visible ?? true,
          featured: dto.featured ?? false,
          comingSoon: dto.comingSoon ?? false,
          landingPath: dto.landing?.trim() || null,
          displayOrder: dto.order ?? 0,
          coverMediaId: cover.mediaId,
          coverKey: cover.key,
          coverAlt: cover.alt,
          seoTitle: (dto.seoTitle ?? '').trim(),
          seoDescription: (dto.seoDescription ?? '').trim(),
          publishedAt: status === 'active' ? new Date() : null,
        },
      });

      if (dto.type === 'manual' && manualProductIds.length > 0) {
        const validProducts = await tx.product.findMany({
          where: { id: { in: manualProductIds } },
          select: { id: true },
        });
        const validSet = new Set(validProducts.map(p => p.id));
        const orderedValid = manualProductIds.filter(pid => validSet.has(pid));
        if (orderedValid.length > 0) {
          await tx.collectionProduct.createMany({
            data: orderedValid.map((productId, position) => ({
              collectionId: col.id,
              productId,
              position,
            })),
          });
        }
      }

      if (dto.type === 'automated' && validatedRules.length > 0) {
        await tx.collectionRule.createMany({
          data: validatedRules.map((rule, position) => ({
            collectionId: col.id,
            field: rule.field,
            operator: rule.operator,
            value: rule.value,
            position,
          })),
        });
      }

      return tx.collection.findUniqueOrThrow({
        where: { id: col.id },
        include: {
          products: { orderBy: { position: 'asc' } },
          rules: { orderBy: { position: 'asc' } },
        },
      });
    });

    await this.audit.record({
      eventType: status === 'active' ? 'collection.published' : 'collection.created',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'collection',
      targetId: created.id,
      targetLabel: created.name,
      description: `Created ${created.type} collection "${created.name}" (${created.status})`,
      outcome: 'success',
      requestId,
    });

    const evaluable = await this.loadEvaluableProducts(false);
    return this.formatCollection(created, evaluable);
  }

  async updateCollection(
    id: string,
    dto: Partial<UpsertCollectionDto>,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const existing = await this.prisma.collection.findUnique({
      where: { id },
      include: { products: true, rules: true },
    });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'COLLECTION_NOT_FOUND',
        message: 'Collection not found.',
      });
    }

    const slug =
      dto.slug !== undefined || dto.name !== undefined
        ? normalizeCatalogueSlug(dto.slug?.trim() || dto.name?.trim() || existing.slug)
        : existing.slug;
    if (!isValidCatalogueSlug(slug)) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_SLUG',
        message: 'Valid collection slug is required.',
      });
    }
    if (slug !== existing.slug) {
      const conflict = await this.prisma.collection.findFirst({
        where: { slug, id: { not: id } },
        select: { id: true },
      });
      if (conflict) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'COLLECTION_SLUG_CONFLICT',
          message: `Slug "${slug}" is already used by another collection.`,
        });
      }
    }

    const nextType = dto.type ?? existing.type;
    const nextStatus = dto.status ?? existing.status;
    const validatedRules =
      dto.conditions !== undefined ? this.parseValidatedRules(dto.conditions) : undefined;

    if (
      nextType === 'automated' &&
      (validatedRules !== undefined ? validatedRules.length === 0 : existing.rules.length === 0)
    ) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'COLLECTION_RULES_REQUIRED',
        message: 'Automated collections require at least one validated selection rule.',
      });
    }

    const cover = dto.image !== undefined ? await this.resolveCoverMedia(dto.image) : undefined;

    const updated = await this.prisma.executeTransaction(async tx => {
      await tx.collection.update({
        where: { id },
        data: {
          slug,
          type: nextType,
          status: nextStatus,
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
          ...(dto.match !== undefined ? { matchMode: dto.match } : {}),
          ...(dto.visible !== undefined ? { visible: dto.visible } : {}),
          ...(dto.featured !== undefined ? { featured: dto.featured } : {}),
          ...(dto.comingSoon !== undefined ? { comingSoon: dto.comingSoon } : {}),
          ...(dto.landing !== undefined ? { landingPath: dto.landing.trim() || null } : {}),
          ...(dto.order !== undefined ? { displayOrder: dto.order } : {}),
          ...(dto.seoTitle !== undefined ? { seoTitle: dto.seoTitle.trim() } : {}),
          ...(dto.seoDescription !== undefined
            ? { seoDescription: dto.seoDescription.trim() }
            : {}),
          publishedAt:
            nextStatus === 'active' ? (existing.publishedAt ?? new Date()) : existing.publishedAt,
          archivedAt: nextStatus === 'archived' ? (existing.archivedAt ?? new Date()) : null,
          ...(cover !== undefined
            ? { coverMediaId: cover.mediaId, coverKey: cover.key, coverAlt: cover.alt }
            : {}),
        },
      });

      if (dto.productIds !== undefined) {
        await tx.collectionProduct.deleteMany({ where: { collectionId: id } });
        const uniqueIds = [...new Set(dto.productIds)];
        if (uniqueIds.length > 0) {
          const validProducts = await tx.product.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true },
          });
          const validSet = new Set(validProducts.map(p => p.id));
          const orderedValid = uniqueIds.filter(pid => validSet.has(pid));
          if (orderedValid.length > 0) {
            await tx.collectionProduct.createMany({
              data: orderedValid.map((productId, position) => ({
                collectionId: id,
                productId,
                position,
              })),
            });
          }
        }
      }

      if (validatedRules !== undefined) {
        await tx.collectionRule.deleteMany({ where: { collectionId: id } });
        if (validatedRules.length > 0) {
          await tx.collectionRule.createMany({
            data: validatedRules.map((rule, position) => ({
              collectionId: id,
              field: rule.field,
              operator: rule.operator,
              value: rule.value,
              position,
            })),
          });
        }
      }

      return tx.collection.findUniqueOrThrow({
        where: { id },
        include: {
          products: { orderBy: { position: 'asc' } },
          rules: { orderBy: { position: 'asc' } },
        },
      });
    });

    const eventType =
      existing.status !== 'active' && nextStatus === 'active'
        ? 'collection.published'
        : nextStatus === 'archived'
          ? 'collection.archived'
          : 'collection.updated';

    await this.audit.record({
      eventType,
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'collection',
      targetId: updated.id,
      targetLabel: updated.name,
      description: `Updated collection "${updated.name}" (${updated.status})`,
      outcome: 'success',
      requestId,
    });

    const evaluable = await this.loadEvaluableProducts(false);
    return this.formatCollection(updated, evaluable);
  }

  async deleteCollection(
    id: string,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const existing = await this.prisma.collection.findUnique({ where: { id } });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'COLLECTION_NOT_FOUND',
        message: 'Collection not found.',
      });
    }
    await this.prisma.collection.delete({ where: { id } });
    await this.audit.record({
      eventType: 'collection.deleted',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'collection',
      targetId: id,
      targetLabel: existing.name,
      description: `Deleted collection "${existing.name}"`,
      outcome: 'success',
      requestId,
    });
    return { deleted: true, id };
  }

  private async formatCollection(
    row: {
      id: string;
      slug: string;
      name: string;
      description: string;
      type: 'manual' | 'automated';
      matchMode: 'all' | 'any';
      status: string;
      visible: boolean;
      featured: boolean;
      comingSoon: boolean;
      landingPath: string | null;
      displayOrder: number;
      coverKey: string | null;
      coverAlt: string;
      seoTitle: string;
      seoDescription: string;
      updatedAt: Date;
      products: Array<{ productId: string; position: number }>;
      rules: Array<{ field: string; operator: string; value: string }>;
    },
    evaluable: ReadonlyArray<EvaluableCollectionProduct>,
  ) {
    const resolvedProductIds = await this.resolveCollectionProductIds(row, evaluable);
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      type: row.type,
      productIds: row.type === 'manual' ? row.products.map(p => p.productId) : resolvedProductIds,
      resolvedProductIds,
      match: row.matchMode,
      conditions: row.rules.map(r => ({
        field: r.field,
        operator: r.operator,
        value: r.value,
      })),
      status: row.status,
      visible: row.visible,
      featured: row.featured,
      comingSoon: row.comingSoon,
      ...(row.landingPath ? { landing: row.landingPath } : {}),
      order: row.displayOrder,
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      updatedAt: row.updatedAt.toISOString(),
      ...(row.coverKey ? { image: { key: row.coverKey, alt: row.coverAlt } } : {}),
    };
  }
}
