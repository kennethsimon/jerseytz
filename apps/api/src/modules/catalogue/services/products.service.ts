import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';

import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sizes, type Size } from '@jerseytz/contracts';
import {
  computeAvailableStock,
  formatCsvRow,
  isValidCatalogueSlug,
  isValidSeasonLabel,
  isValidSku,
  normalizeCatalogueSlug,
  normalizeSku,
  validateCommercialPricing,
  validateProductLifecycleTransition,
  validateProductPublicationReadiness,
  validateVariantUniqueness,
} from '@jerseytz/domain';
import { ApplicationException } from '../../../common/exceptions/application.exception.js';
import type { ResolvedAuthenticatedStaff } from '../../sessions/staff-session.service.js';
import { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import { PersonalizationService } from '../../personalization/personalization.service.js';
import { SecurityAuditService } from '../../security-audit/security-audit.service.js';
import type {
  AdminCatalogueQueryDto,
  BulkProductsOperationDto,
  CatalogueMediaRefDto,
  CreateOrUpdateProductDto,
  PatchProductDto,
  PatchProductVariantDto,
  ProductVariantInputDto,
} from '../dto/catalogue.dto.js';
import { CollectionsService } from './collections.service.js';
import { TaxonomyService } from './taxonomy.service.js';

const PRODUCT_INCLUDE = {
  media: { orderBy: { position: 'asc' as const }, include: { mediaAsset: true } },
  variants: {
    orderBy: [{ position: 'asc' as const }, { createdAt: 'asc' as const }],
    include: {
      balances: {
        where: { verified: true, location: { active: true } },
        include: { location: { select: { code: true } } },
      },
    },
  },
  personalization: true,
  slugRedirects: { orderBy: { createdAt: 'asc' as const } },
  team: { select: { id: true, name: true, slug: true, country: true, status: true, type: true } },
  brand: { select: { id: true, name: true, slug: true, status: true } },
} satisfies Prisma.ProductInclude;

@Injectable()
export class ProductsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PersonalizationService) private readonly personalization: PersonalizationService,
    @Inject(TaxonomyService) private readonly taxonomy: TaxonomyService,
    @Inject(CollectionsService) private readonly collections: CollectionsService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  private hasPerm(staff: ResolvedAuthenticatedStaff['staff'], perm: string): boolean {
    return staff.isOwner || staff.permissions.includes(perm as never);
  }

  private async resolveProductMediaRefs(refs: CatalogueMediaRefDto[]) {
    const resolved: Array<{
      mediaAssetId: string | null;
      mediaKey: string;
      altText: string;
      viewType: string;
      position: number;
      isUnready: boolean;
    }> = [];

    for (let idx = 0; idx < refs.length; idx += 1) {
      const ref = refs[idx]!;
      const cleanKey = ref.key.trim();
      if (!cleanKey) continue;

      const lookupPath = cleanKey.startsWith('/catalogue-media/')
        ? decodeURIComponent(cleanKey.slice('/catalogue-media/'.length))
        : cleanKey;

      const asset = await this.prisma.mediaAsset.findFirst({
        where: {
          archivedAt: null,
          OR: [
            ...(ref.mediaAssetId ? [{ id: ref.mediaAssetId }] : []),
            { publicPath: lookupPath },
            { publicPath: cleanKey },
          ],
        },
        select: { id: true, status: true, altText: true, publicPath: true },
      });

      if (!asset || asset.status !== 'ready') {
        throw new ApplicationException({
          status: HttpStatus.BAD_REQUEST,
          code: 'UNTRUSTED_MEDIA_REFERENCE',
          message: `Media key "${cleanKey}" does not reference a trusted storage asset.`,
        });
      }

      resolved.push({
        mediaAssetId: asset.id,
        mediaKey: asset.publicPath,
        altText: (ref.alt ?? asset?.altText ?? '').trim(),
        viewType: ref.view ?? (idx === 0 ? 'Front' : idx === 1 ? 'Back' : 'Side'),
        position: idx,
        isUnready: asset ? asset.status !== 'ready' : false,
      });
    }
    return resolved;
  }

  async listProducts(query: AdminCatalogueQueryDto, staff: ResolvedAuthenticatedStaff['staff']) {
    const page = query.page ?? 1;
    const pageSize = query.limit ?? 50;
    const search = query.q?.trim();
    const canViewCost = this.hasPerm(staff, 'products.view_cost');

    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.teamId ? { teamId: query.teamId } : {}),
      ...(query.brandId ? { brandId: query.brandId } : {}),
      ...(query.season ? { seasonLabel: query.season } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { slug: { contains: search, mode: 'insensitive' as const } },
              { seasonLabel: { contains: search, mode: 'insensitive' as const } },
              { variants: { some: { sku: { contains: search, mode: 'insensitive' as const } } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: PRODUCT_INCLUDE,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      items: rows.map(row => this.formatManagedProduct(row, canViewCost, staff)),
      total,
      page,
      pageSize,
    };
  }

  async getProduct(id: string, staff: ResolvedAuthenticatedStaff['staff']) {
    const row = await this.prisma.product.findUnique({
      where: { id },
      include: PRODUCT_INCLUDE,
    });
    if (!row) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found.',
      });
    }
    return this.formatManagedProduct(row, this.hasPerm(staff, 'products.view_cost'), staff);
  }

  async createProduct(
    dto: CreateOrUpdateProductDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
    ipAddress?: string,
  ) {
    const canViewCost = this.hasPerm(staff, 'products.view_cost');
    if (dto.cost !== undefined && dto.cost !== null && !canViewCost) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'MISSING_COST_PERMISSION',
        message: 'Permission "products.view_cost" is required to set supplier unit cost.',
      });
    }

    const slug = normalizeCatalogueSlug(dto.slug?.trim() || dto.name);
    if (!isValidCatalogueSlug(slug)) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_SLUG',
        message: 'A valid URL slug (2–120 lowercase alphanumeric/hyphen characters) is required.',
      });
    }

    const id = dto.id?.trim() || slug || randomUUID();
    const existingSlugOrId = await this.prisma.product.findFirst({
      where: { OR: [{ id }, { slug }] },
      select: { id: true, slug: true },
    });
    if (existingSlugOrId) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'PRODUCT_SLUG_CONFLICT',
        message: `A product with ID or slug "${slug}" already exists.`,
      });
    }

    const pricingErrors = validateCommercialPricing({
      priceTzs: dto.price,
      compareAtPriceTzs: dto.compareAtPrice ?? null,
      costPriceTzs: dto.cost ?? null,
    });
    if (pricingErrors.length > 0) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_COMMERCIAL_PRICING',
        message: pricingErrors.join(' '),
        details: pricingErrors.map(message => ({ message })),
      });
    }

    if (!isValidSeasonLabel(dto.season)) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_SEASON_LABEL',
        message: 'A valid season or retro era label is required.',
      });
    }

    const teamId = dto.teamId?.trim() || null;
    const brandId = dto.brandId?.trim() || null;
    const [team, brand] = await Promise.all([
      teamId ? this.prisma.team.findUnique({ where: { id: teamId } }) : Promise.resolve(null),
      brandId ? this.prisma.brand.findUnique({ where: { id: brandId } }) : Promise.resolve(null),
    ]);
    if (teamId && !team) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_TEAM_REFERENCE',
        message: `Referenced team "${teamId}" does not exist.`,
      });
    }
    if (brandId && !brand) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_BRAND_REFERENCE',
        message: `Referenced brand "${brandId}" does not exist.`,
      });
    }

    const mediaRefs = await this.resolveProductMediaRefs(dto.media ?? []);
    const personalizationCfg = this.personalization.normalizeAndValidateConfig(
      dto.personalization ?? { enabled: false },
    );

    const rawVariants: ProductVariantInputDto[] =
      dto.variants && dto.variants.length > 0
        ? dto.variants
        : sizes
            .filter(s => s !== 'XXXL')
            .map(size => ({
              id: `${id}-${size}`,
              size,
              sku: `${slug.toUpperCase()}-${size}`,
              active: true,
              tracked: false,
            }));

    const variantErrors = validateVariantUniqueness(
      rawVariants.map(v => ({
        id: v.id,
        size: v.size,
        editionCode: v.editionCode,
        sku: v.sku,
        priceOverrideTzs: v.price ?? null,
        compareAtPriceOverrideTzs: v.compareAtPrice ?? null,
        costOverrideTzs: v.cost ?? null,
      })),
      dto.price,
    );
    if (variantErrors.length > 0) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_VARIANTS',
        message: variantErrors.join(' '),
        details: variantErrors.map(message => ({ message })),
      });
    }

    const normalizedSkus = rawVariants.map(v => normalizeSku(v.sku));
    const existingSkuRow = await this.prisma.productVariant.findFirst({
      where: { sku: { in: normalizedSkus } },
      select: { sku: true },
    });
    if (existingSkuRow) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'SKU_ALREADY_EXISTS',
        message: `SKU "${existingSkuRow.sku}" is already assigned to another variant.`,
      });
    }

    const targetStatus = dto.status ?? 'draft';
    if (targetStatus === 'active') {
      if (!this.hasPerm(staff, 'products.update')) {
        throw new ApplicationException({
          status: HttpStatus.FORBIDDEN,
          code: 'MISSING_PUBLISH_PERMISSION',
          message: 'Permission "products.update" is required to publish products.',
        });
      }
      const pubCheck = validateProductPublicationReadiness({
        name: dto.name,
        slug,
        description: dto.description ?? '',
        category: dto.category,
        jerseyType: dto.jerseyType ?? 'home',
        season: dto.season,
        edition: dto.edition ?? 'Home jersey',
        brandId,
        brandActive: brand?.status === 'active',
        teamId,
        teamActive: team?.status === 'active',
        priceTzs: dto.price,
        compareAtPriceTzs: dto.compareAtPrice ?? null,
        costPriceTzs: dto.cost ?? null,
        mediaCount: mediaRefs.length,
        hasUnreadyMedia: mediaRefs.some(m => m.isUnready),
        variants: rawVariants.map(v => ({
          size: v.size,
          editionCode: v.editionCode,
          sku: v.sku,
          active: v.active ?? true,
          priceOverrideTzs: v.price ?? null,
          compareAtPriceOverrideTzs: v.compareAtPrice ?? null,
          costOverrideTzs: v.cost ?? null,
        })),
        personalization: {
          enabled: personalizationCfg.enabled,
          fee: personalizationCfg.surchargeTzs,
          maxNameLength: personalizationCfg.maxNameLength,
          minNumber: personalizationCfg.minNumber,
          maxNumber: personalizationCfg.maxNumber,
          allowName: personalizationCfg.allowName,
          allowNumber: personalizationCfg.allowNumber,
        },
      });
      if (!pubCheck.ready) {
        throw new ApplicationException({
          status: HttpStatus.BAD_REQUEST,
          code: 'PRODUCT_NOT_READY_FOR_PUBLICATION',
          message: pubCheck.errors.join(' '),
          details: pubCheck.errors.map(message => ({ message })),
        });
      }
    }

    const seasonId = await this.taxonomy.ensureSeasonRecord(dto.season);

    const created = await this.prisma.executeTransaction(async tx => {
      const prod = await tx.product.create({
        data: {
          id,
          slug,
          name: dto.name.trim(),
          shortDescription: (dto.shortDescription ?? '').trim(),
          description: (dto.description ?? '').trim(),
          productType: (dto.type ?? 'Football jersey').trim(),
          category: dto.category,
          jerseyType: dto.jerseyType ?? 'home',
          edition: (dto.edition ?? 'Home jersey').trim(),
          seasonLabel: dto.season.trim(),
          seasonId,
          teamId,
          brandId,
          country: team?.country ?? '',
          fit: (dto.fit ?? '').trim(),
          material: (dto.material ?? '').trim(),
          care: (dto.care ?? '').trim(),
          basePriceTzs: dto.price,
          compareAtPriceTzs: dto.compareAtPrice ?? null,
          costPriceTzs: canViewCost ? (dto.cost ?? null) : null,
          status: targetStatus,
          visible: dto.visible ?? true,
          featured: dto.featured ?? false,
          tags: (dto.tags ?? []).map(t => t.trim()).filter(Boolean),
          seoTitle: (dto.seoTitle ?? '').trim(),
          seoDescription: (dto.seoDescription ?? '').trim(),
          publishedAt: targetStatus === 'active' ? new Date() : null,
          archivedAt: targetStatus === 'archived' ? new Date() : null,
        },
      });

      if (mediaRefs.length > 0) {
        await tx.productMedia.createMany({
          data: mediaRefs.map(m => ({
            productId: prod.id,
            mediaAssetId: m.mediaAssetId,
            mediaKey: m.mediaKey,
            altText: m.altText,
            viewType: m.viewType,
            position: m.position,
          })),
        });
      }

      for (let idx = 0; idx < rawVariants.length; idx += 1) {
        const v = rawVariants[idx]!;
        const variantId = v.id?.trim() || `${prod.id}-${v.size}`;
        await tx.productVariant.create({
          data: {
            id: variantId,
            productId: prod.id,
            sku: normalizeSku(v.sku),
            size: v.size,
            editionCode: (v.editionCode ?? 'default').trim(),
            barcode: (v.barcode ?? '').trim(),
            priceOverrideTzs: v.price ?? null,
            compareAtPriceOverrideTzs: v.compareAtPrice ?? null,
            costOverrideTzs: canViewCost ? (v.cost ?? null) : null,
            weightGrams: v.weightGrams ?? null,
            active: v.active ?? true,
            tracked: v.tracked ?? false,
            lowStockThreshold: v.threshold ?? 4,
            reorderQuantity: v.reorderQuantity ?? 10,
            stockPolicy: v.stockPolicy ?? 'deny',
            personalizationEligible: v.personalizationEligible ?? true,
            position: idx,
          },
        });
      }

      await tx.productPersonalizationConfig.create({
        data: {
          productId: prod.id,
          enabled: personalizationCfg.enabled,
          allowName: personalizationCfg.allowName,
          allowNumber: personalizationCfg.allowNumber,
          surchargeTzs: personalizationCfg.surchargeTzs,
          maxNameLength: personalizationCfg.maxNameLength,
          minNumber: personalizationCfg.minNumber,
          maxNumber: personalizationCfg.maxNumber,
          allowedCharacters: personalizationCfg.allowedCharacters,
          instructions: personalizationCfg.instructions,
          styleConfig: personalizationCfg.styleConfig as object,
          playersJson: personalizationCfg.players as unknown as object,
        },
      });

      const aliases = (dto.aliases ?? [])
        .map(a => normalizeCatalogueSlug(a))
        .filter(a => isValidCatalogueSlug(a) && a !== slug);
      for (const alias of aliases) {
        await tx.productSlugRedirect.upsert({
          where: { slug: alias },
          update: { productId: prod.id },
          create: { slug: alias, productId: prod.id },
        });
      }

      return tx.product.findUniqueOrThrow({
        where: { id: prod.id },
        include: PRODUCT_INCLUDE,
      });
    });

    await this.audit.record({
      eventType: targetStatus === 'active' ? 'product.published' : 'product.created',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'product',
      targetId: created.id,
      targetLabel: created.name,
      description: `Created product "${created.name}" (${created.status})`,
      outcome: 'success',
      requestId,
      ipAddress,
      metadata: {
        slug: created.slug,
        priceTzs: created.basePriceTzs,
        variantCount: created.variants.length,
      },
    });

    return this.formatManagedProduct(created, canViewCost, staff);
  }

  async updateProduct(
    id: string,
    dto: PatchProductDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: PRODUCT_INCLUDE,
    });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found.',
      });
    }

    const canViewCost = this.hasPerm(staff, 'products.view_cost');
    const canManagePricing = this.hasPerm(staff, 'products.manage_pricing');

    if (dto.cost !== undefined && dto.cost !== existing.costPriceTzs && !canViewCost) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'MISSING_COST_PERMISSION',
        message: 'Permission "products.view_cost" is required to modify supplier unit cost.',
      });
    }

    const priceChanged =
      (dto.price !== undefined && dto.price !== existing.basePriceTzs) ||
      (dto.compareAtPrice !== undefined && dto.compareAtPrice !== existing.compareAtPriceTzs);
    if (priceChanged && !canManagePricing) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'MISSING_PRICING_PERMISSION',
        message: 'Permission "products.manage_pricing" is required to modify selling prices.',
      });
    }

    const nextStatus = dto.status ?? existing.status;
    if (
      nextStatus === 'archived' &&
      existing.status !== 'archived' &&
      !this.hasPerm(staff, 'products.archive')
    ) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'MISSING_ARCHIVE_PERMISSION',
        message: 'Permission "products.archive" is required to archive products.',
      });
    }

    const lifecycleCheck = validateProductLifecycleTransition(existing.status, nextStatus);
    if (!lifecycleCheck.allowed) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'INVALID_PRODUCT_LIFECYCLE_TRANSITION',
        message: lifecycleCheck.reason ?? 'Invalid product status transition.',
      });
    }

    const nextName = dto.name?.trim() ?? existing.name;
    const nextSlug =
      dto.slug !== undefined ? normalizeCatalogueSlug(dto.slug.trim() || nextName) : existing.slug;
    if (!isValidCatalogueSlug(nextSlug)) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_SLUG',
        message: 'Valid product slug is required.',
      });
    }
    if (nextSlug !== existing.slug) {
      const slugConflict = await this.prisma.product.findFirst({
        where: { slug: nextSlug, id: { not: id } },
        select: { id: true },
      });
      if (slugConflict) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'PRODUCT_SLUG_CONFLICT',
          message: `Slug "${nextSlug}" is already used by another product.`,
        });
      }
    }

    const nextPrice = dto.price ?? existing.basePriceTzs;
    const nextCompareAt =
      dto.compareAtPrice !== undefined ? dto.compareAtPrice : existing.compareAtPriceTzs;
    const nextCost = dto.cost !== undefined && canViewCost ? dto.cost : existing.costPriceTzs;

    const pricingErrors = validateCommercialPricing({
      priceTzs: nextPrice,
      compareAtPriceTzs: nextCompareAt,
      costPriceTzs: nextCost,
    });
    if (pricingErrors.length > 0) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_COMMERCIAL_PRICING',
        message: pricingErrors.join(' '),
      });
    }

    const nextSeason = dto.season?.trim() ?? existing.seasonLabel;
    if (!isValidSeasonLabel(nextSeason)) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_SEASON_LABEL',
        message: 'Valid season label is required.',
      });
    }

    const nextTeamId = dto.teamId !== undefined ? dto.teamId?.trim() || null : existing.teamId;
    const nextBrandId = dto.brandId !== undefined ? dto.brandId?.trim() || null : existing.brandId;

    const [team, brand] = await Promise.all([
      nextTeamId
        ? this.prisma.team.findUnique({ where: { id: nextTeamId } })
        : Promise.resolve(null),
      nextBrandId
        ? this.prisma.brand.findUnique({ where: { id: nextBrandId } })
        : Promise.resolve(null),
    ]);
    if (nextTeamId && !team) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_TEAM_REFERENCE',
        message: `Referenced team "${nextTeamId}" does not exist.`,
      });
    }
    if (nextBrandId && !brand) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_BRAND_REFERENCE',
        message: `Referenced brand "${nextBrandId}" does not exist.`,
      });
    }

    const mediaRefs =
      dto.media !== undefined
        ? await this.resolveProductMediaRefs(dto.media)
        : existing.media.map((m, idx) => ({
            mediaAssetId: m.mediaAssetId,
            mediaKey: m.mediaKey,
            altText: m.altText,
            viewType: m.viewType,
            position: idx,
            isUnready: m.mediaAsset?.status !== 'ready',
          }));

    const personalizationCfg =
      dto.personalization !== undefined
        ? this.personalization.normalizeAndValidateConfig(dto.personalization)
        : existing.personalization
          ? {
              enabled: existing.personalization.enabled,
              allowName: existing.personalization.allowName,
              allowNumber: existing.personalization.allowNumber,
              surchargeTzs: existing.personalization.surchargeTzs,
              maxNameLength: existing.personalization.maxNameLength,
              minNumber: existing.personalization.minNumber,
              maxNumber: existing.personalization.maxNumber,
              allowedCharacters: existing.personalization.allowedCharacters,
              instructions: existing.personalization.instructions,
              styleConfig: (existing.personalization.styleConfig ?? {}) as Record<string, unknown>,
              players: Array.isArray(existing.personalization.playersJson)
                ? (existing.personalization.playersJson as Array<{ name: string; number: string }>)
                : [],
            }
          : this.personalization.normalizeAndValidateConfig({ enabled: false });

    const candidateVariants =
      dto.variants !== undefined
        ? dto.variants.map(v => ({
            id: v.id,
            size: v.size,
            editionCode: v.editionCode ?? 'default',
            sku: v.sku,
            barcode: v.barcode ?? '',
            priceOverrideTzs: v.price ?? null,
            compareAtPriceOverrideTzs: v.compareAtPrice ?? null,
            costOverrideTzs: v.cost ?? null,
            weightGrams: v.weightGrams ?? null,
            active: v.active ?? true,
            tracked: v.tracked ?? false,
            threshold: v.threshold ?? 4,
            reorderQuantity: v.reorderQuantity ?? 10,
            stockPolicy: v.stockPolicy ?? 'deny',
            personalizationEligible: v.personalizationEligible ?? true,
          }))
        : existing.variants.map(v => ({
            id: v.id,
            size: v.size as Size,
            editionCode: v.editionCode,
            sku: v.sku,
            barcode: v.barcode,
            priceOverrideTzs: v.priceOverrideTzs,
            compareAtPriceOverrideTzs: v.compareAtPriceOverrideTzs,
            costOverrideTzs: v.costOverrideTzs,
            weightGrams: v.weightGrams,
            active: v.active,
            tracked: v.tracked,
            threshold: v.lowStockThreshold,
            reorderQuantity: v.reorderQuantity,
            stockPolicy: v.stockPolicy as 'deny' | 'allow-backorder',
            personalizationEligible: v.personalizationEligible,
          }));

    if (dto.variants !== undefined) {
      const variantErrors = validateVariantUniqueness(candidateVariants, nextPrice);
      if (variantErrors.length > 0) {
        throw new ApplicationException({
          status: HttpStatus.BAD_REQUEST,
          code: 'INVALID_VARIANTS',
          message: variantErrors.join(' '),
          details: variantErrors.map(message => ({ message })),
        });
      }
      const skus = candidateVariants.map(v => normalizeSku(v.sku));
      const externalSkuConflict = await this.prisma.productVariant.findFirst({
        where: { sku: { in: skus }, productId: { not: id } },
        select: { sku: true },
      });
      if (externalSkuConflict) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'SKU_ALREADY_EXISTS',
          message: `SKU "${externalSkuConflict.sku}" is already assigned to another product's variant.`,
        });
      }
    }

    const nextDescription = dto.description?.trim() ?? existing.description;
    const nextCategory = dto.category ?? existing.category;
    const nextJerseyType = dto.jerseyType ?? existing.jerseyType;
    const nextEdition = dto.edition?.trim() ?? existing.edition;

    if (nextStatus === 'active') {
      const pubCheck = validateProductPublicationReadiness({
        name: nextName,
        slug: nextSlug,
        description: nextDescription,
        category: nextCategory,
        jerseyType: nextJerseyType,
        season: nextSeason,
        edition: nextEdition,
        brandId: nextBrandId,
        brandActive: brand?.status === 'active',
        teamId: nextTeamId,
        teamActive: team?.status === 'active',
        priceTzs: nextPrice,
        compareAtPriceTzs: nextCompareAt,
        costPriceTzs: nextCost,
        mediaCount: mediaRefs.length,
        hasUnreadyMedia: mediaRefs.some(m => m.isUnready),
        variants: candidateVariants,
        personalization: {
          enabled: personalizationCfg.enabled,
          fee: personalizationCfg.surchargeTzs,
          maxNameLength: personalizationCfg.maxNameLength,
          minNumber: personalizationCfg.minNumber,
          maxNumber: personalizationCfg.maxNumber,
          allowName: personalizationCfg.allowName,
          allowNumber: personalizationCfg.allowNumber,
        },
      });
      if (!pubCheck.ready) {
        throw new ApplicationException({
          status: HttpStatus.BAD_REQUEST,
          code: 'PRODUCT_NOT_READY_FOR_PUBLICATION',
          message: pubCheck.errors.join(' '),
          details: pubCheck.errors.map(message => ({ message })),
        });
      }
    }

    const seasonId = await this.taxonomy.ensureSeasonRecord(nextSeason);

    const updated = await this.prisma.executeTransaction(async tx => {
      await tx.product.update({
        where: { id },
        data: {
          slug: nextSlug,
          name: nextName,
          description: nextDescription,
          category: nextCategory,
          jerseyType: nextJerseyType,
          edition: nextEdition,
          seasonLabel: nextSeason,
          seasonId,
          teamId: nextTeamId,
          brandId: nextBrandId,
          country: team?.country ?? existing.country,
          basePriceTzs: nextPrice,
          compareAtPriceTzs: nextCompareAt,
          costPriceTzs: nextCost,
          status: nextStatus,
          ...(dto.shortDescription !== undefined
            ? { shortDescription: dto.shortDescription.trim() }
            : {}),
          ...(dto.type !== undefined ? { productType: dto.type.trim() } : {}),
          ...(dto.visible !== undefined ? { visible: dto.visible } : {}),
          ...(dto.featured !== undefined ? { featured: dto.featured } : {}),
          ...(dto.fit !== undefined ? { fit: dto.fit.trim() } : {}),
          ...(dto.material !== undefined ? { material: dto.material.trim() } : {}),
          ...(dto.care !== undefined ? { care: dto.care.trim() } : {}),
          ...(dto.seoTitle !== undefined ? { seoTitle: dto.seoTitle.trim() } : {}),
          ...(dto.seoDescription !== undefined
            ? { seoDescription: dto.seoDescription.trim() }
            : {}),
          ...(dto.tags !== undefined ? { tags: dto.tags.map(t => t.trim()).filter(Boolean) } : {}),
          publishedAt:
            nextStatus === 'active' ? (existing.publishedAt ?? new Date()) : existing.publishedAt,
          archivedAt: nextStatus === 'archived' ? (existing.archivedAt ?? new Date()) : null,
        },
      });

      // Automatically preserve old slug as redirect when slug changes
      if (nextSlug !== existing.slug) {
        await tx.productSlugRedirect.deleteMany({ where: { slug: nextSlug } });
        await tx.productSlugRedirect.upsert({
          where: { slug: existing.slug },
          update: { productId: id },
          create: { slug: existing.slug, productId: id },
        });
      }

      if (dto.aliases !== undefined) {
        const normalizedAliases = dto.aliases
          .map(a => normalizeCatalogueSlug(a))
          .filter(a => isValidCatalogueSlug(a) && a !== nextSlug);
        for (const alias of normalizedAliases) {
          await tx.productSlugRedirect.upsert({
            where: { slug: alias },
            update: { productId: id },
            create: { slug: alias, productId: id },
          });
        }
      }

      if (dto.media !== undefined) {
        await tx.productMedia.deleteMany({ where: { productId: id } });
        if (mediaRefs.length > 0) {
          await tx.productMedia.createMany({
            data: mediaRefs.map(m => ({
              productId: id,
              mediaAssetId: m.mediaAssetId,
              mediaKey: m.mediaKey,
              altText: m.altText,
              viewType: m.viewType,
              position: m.position,
            })),
          });
        }
      }

      if (dto.variants !== undefined) {
        const existingById = new Map(existing.variants.map(v => [v.id, v]));
        const existingByCombo = new Map(
          existing.variants.map(v => [`${v.size}::${v.editionCode.toLowerCase()}`, v]),
        );
        const keptVariantIds = new Set<string>();

        for (let idx = 0; idx < candidateVariants.length; idx += 1) {
          const cv = candidateVariants[idx]!;
          const comboKey = `${cv.size}::${cv.editionCode.toLowerCase()}`;
          const matchedExisting =
            (cv.id ? existingById.get(cv.id) : undefined) ?? existingByCombo.get(comboKey);

          if (matchedExisting) {
            keptVariantIds.add(matchedExisting.id);
            await tx.productVariant.update({
              where: { id: matchedExisting.id },
              data: {
                sku: normalizeSku(cv.sku),
                size: cv.size,
                editionCode: cv.editionCode,
                barcode: cv.barcode,
                priceOverrideTzs: cv.priceOverrideTzs,
                compareAtPriceOverrideTzs: cv.compareAtPriceOverrideTzs,
                ...(canViewCost ? { costOverrideTzs: cv.costOverrideTzs } : {}),
                weightGrams: cv.weightGrams,
                active: cv.active,
                tracked: cv.tracked,
                lowStockThreshold: cv.threshold,
                reorderQuantity: cv.reorderQuantity,
                stockPolicy: cv.stockPolicy,
                personalizationEligible: cv.personalizationEligible,
                position: idx,
                archivedAt: cv.active ? null : (matchedExisting.archivedAt ?? new Date()),
              },
            });
          } else {
            const newId = cv.id?.trim() || `${id}-${cv.size}-${randomUUID().slice(0, 6)}`;
            const createdVariant = await tx.productVariant.create({
              data: {
                id: newId,
                productId: id,
                sku: normalizeSku(cv.sku),
                size: cv.size,
                editionCode: cv.editionCode,
                barcode: cv.barcode,
                priceOverrideTzs: cv.priceOverrideTzs,
                compareAtPriceOverrideTzs: cv.compareAtPriceOverrideTzs,
                costOverrideTzs: canViewCost ? cv.costOverrideTzs : null,
                weightGrams: cv.weightGrams,
                active: cv.active,
                tracked: cv.tracked,
                lowStockThreshold: cv.threshold,
                reorderQuantity: cv.reorderQuantity,
                stockPolicy: cv.stockPolicy,
                personalizationEligible: cv.personalizationEligible,
                position: idx,
              },
            });
            keptVariantIds.add(createdVariant.id);
          }
        }

        // Deactivate removed variants safely without physically deleting historical inventory rows
        const removedVariants = existing.variants.filter(v => !keptVariantIds.has(v.id));
        for (const rv of removedVariants) {
          const [balCount, movCount] = await Promise.all([
            tx.inventoryBalance.count({ where: { variantId: rv.id } }),
            tx.inventoryMovement.count({ where: { variantId: rv.id } }),
          ]);
          if (balCount === 0 && movCount === 0) {
            await tx.productVariant.delete({ where: { id: rv.id } });
          } else {
            await tx.productVariant.update({
              where: { id: rv.id },
              data: { active: false, archivedAt: new Date() },
            });
          }
        }
      }

      if (dto.personalization !== undefined) {
        await tx.productPersonalizationConfig.upsert({
          where: { productId: id },
          update: {
            enabled: personalizationCfg.enabled,
            allowName: personalizationCfg.allowName,
            allowNumber: personalizationCfg.allowNumber,
            surchargeTzs: personalizationCfg.surchargeTzs,
            maxNameLength: personalizationCfg.maxNameLength,
            minNumber: personalizationCfg.minNumber,
            maxNumber: personalizationCfg.maxNumber,
            allowedCharacters: personalizationCfg.allowedCharacters,
            instructions: personalizationCfg.instructions,
            styleConfig: personalizationCfg.styleConfig as object,
            playersJson: personalizationCfg.players as unknown as object,
          },
          create: {
            productId: id,
            enabled: personalizationCfg.enabled,
            allowName: personalizationCfg.allowName,
            allowNumber: personalizationCfg.allowNumber,
            surchargeTzs: personalizationCfg.surchargeTzs,
            maxNameLength: personalizationCfg.maxNameLength,
            minNumber: personalizationCfg.minNumber,
            maxNumber: personalizationCfg.maxNumber,
            allowedCharacters: personalizationCfg.allowedCharacters,
            instructions: personalizationCfg.instructions,
            styleConfig: personalizationCfg.styleConfig as object,
            playersJson: personalizationCfg.players as unknown as object,
          },
        });
      }

      return tx.product.findUniqueOrThrow({
        where: { id },
        include: PRODUCT_INCLUDE,
      });
    });

    if (priceChanged) {
      await this.audit.record({
        eventType: 'product.price_changed',
        category: 'catalogue',
        actorType: 'staff',
        actorStaffId: staff.id,
        actorLabel: staff.email,
        actorRoleLabel: staff.primaryRoleName,
        targetType: 'product',
        targetId: updated.id,
        targetLabel: updated.name,
        description: `Updated price on "${updated.name}" from ${existing.basePriceTzs} to ${updated.basePriceTzs} TZS`,
        outcome: 'success',
        requestId,
        ipAddress,
        metadata: {
          previousPriceTzs: existing.basePriceTzs,
          newPriceTzs: updated.basePriceTzs,
          previousCompareAtTzs: existing.compareAtPriceTzs,
          newCompareAtTzs: updated.compareAtPriceTzs,
        },
      });
    }

    const lifecycleEvent =
      existing.status !== 'active' && nextStatus === 'active'
        ? 'product.published'
        : existing.status === 'active' && nextStatus === 'draft'
          ? 'product.unpublished'
          : nextStatus === 'archived' && existing.status !== 'archived'
            ? 'product.archived'
            : 'product.updated';

    await this.audit.record({
      eventType: lifecycleEvent,
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'product',
      targetId: updated.id,
      targetLabel: updated.name,
      description: `Updated product "${updated.name}" (${updated.status})`,
      outcome: 'success',
      requestId,
      ipAddress,
    });

    return this.formatManagedProduct(updated, canViewCost, staff);
  }

  async publishProduct(id: string, staff: ResolvedAuthenticatedStaff['staff'], requestId?: string) {
    return this.updateProduct(id, { status: 'active', visible: true }, staff, requestId);
  }

  async unpublishProduct(
    id: string,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    return this.updateProduct(id, { status: 'draft' }, staff, requestId);
  }

  async archiveProduct(id: string, staff: ResolvedAuthenticatedStaff['staff'], requestId?: string) {
    return this.updateProduct(id, { status: 'archived' }, staff, requestId);
  }

  async duplicateProduct(
    id: string,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const source = await this.prisma.product.findUnique({
      where: { id },
      include: PRODUCT_INCLUDE,
    });
    if (!source) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'PRODUCT_NOT_FOUND',
        message: 'Source product not found.',
      });
    }

    const suffix = randomUUID().slice(0, 5);
    const copySlug = normalizeCatalogueSlug(`${source.slug}-copy-${suffix}`);
    const copyName = `${source.name} (Copy)`;

    return this.createProduct(
      {
        id: copySlug,
        slug: copySlug,
        name: copyName,
        shortDescription: source.shortDescription,
        description: source.description,
        type: source.productType,
        category: source.category,
        jerseyType: source.jerseyType,
        season: source.seasonLabel,
        edition: source.edition,
        teamId: source.teamId,
        brandId: source.brandId,
        price: source.basePriceTzs,
        compareAtPrice: source.compareAtPriceTzs,
        ...(this.hasPerm(staff, 'products.view_cost') ? { cost: source.costPriceTzs } : {}),
        status: 'draft',
        visible: true,
        featured: false,
        fit: source.fit,
        material: source.material,
        care: source.care,
        seoTitle: source.seoTitle,
        seoDescription: source.seoDescription,
        tags: source.tags,
        media: source.media.map(m => ({
          key: m.mediaKey,
          alt: m.altText,
          view: m.viewType as 'Front' | 'Back' | 'Side' | 'Crest' | 'Fabric' | 'Lifestyle',
          mediaAssetId: m.mediaAssetId ?? undefined,
        })),
        variants: source.variants
          .filter(v => v.active)
          .map(v => ({
            id: `${copySlug}-${v.size}`,
            size: v.size as Size,
            editionCode: v.editionCode,
            sku: normalizeSku(`${copySlug}-${v.size}`),
            barcode: '',
            price: v.priceOverrideTzs,
            compareAtPrice: v.compareAtPriceOverrideTzs,
            active: true,
            tracked: false,
            threshold: v.lowStockThreshold ?? 4,
            reorderQuantity: v.reorderQuantity,
            stockPolicy: v.stockPolicy as 'deny' | 'allow-backorder',
          })),
        personalization: source.personalization
          ? {
              enabled: source.personalization.enabled,
              allowName: source.personalization.allowName,
              allowNumber: source.personalization.allowNumber,
              fee: source.personalization.surchargeTzs,
              maxNameLength: source.personalization.maxNameLength,
              minNumber: source.personalization.minNumber,
              maxNumber: source.personalization.maxNumber,
              instructions: source.personalization.instructions,
            }
          : { enabled: false },
      },
      staff,
      requestId,
    );
  }

  async deleteDraftProduct(
    id: string,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: { variants: { select: { id: true } } },
    });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found.',
      });
    }
    if (existing.status !== 'draft') {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'DELETE_REQUIRES_DRAFT',
        message:
          'Only draft products without operational history can be permanently deleted. Archive active products instead.',
      });
    }

    const variantIds = existing.variants.map(v => v.id);
    if (variantIds.length > 0) {
      const [balCount, movCount] = await Promise.all([
        this.prisma.inventoryBalance.count({ where: { variantId: { in: variantIds } } }),
        this.prisma.inventoryMovement.count({ where: { variantId: { in: variantIds } } }),
      ]);
      if (balCount > 0 || movCount > 0) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'PRODUCT_HAS_INVENTORY_HISTORY',
          message:
            'Cannot delete a product whose variants have inventory balances or stock movements. Archive the product instead.',
        });
      }
    }

    await this.prisma.executeTransaction(async tx => {
      await tx.productVariant.deleteMany({ where: { productId: id } });
      await tx.product.delete({ where: { id } });
    });

    await this.audit.record({
      eventType: 'product.deleted',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'product',
      targetId: id,
      targetLabel: existing.name,
      description: `Deleted unused draft product "${existing.name}"`,
      outcome: 'success',
      requestId,
    });

    return { deleted: true, id };
  }

  // ==================== VARIANTS ====================

  async listProductVariants(productId: string, staff: ResolvedAuthenticatedStaff['staff']) {
    const product = await this.getProduct(productId, staff);
    return product.variants;
  }

  async createProductVariant(
    productId: string,
    dto: ProductVariantInputDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { variants: true },
    });
    if (!product) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'PRODUCT_NOT_FOUND',
        message: 'Parent product not found.',
      });
    }

    const canViewCost = this.hasPerm(staff, 'products.view_cost');
    const normalizedSku = normalizeSku(dto.sku);
    if (!isValidSku(normalizedSku)) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_SKU',
        message: `Invalid SKU "${dto.sku}".`,
      });
    }

    const editionCode = (dto.editionCode ?? 'default').trim();
    const duplicateCombo = product.variants.find(
      v => v.size === dto.size && v.editionCode.toLowerCase() === editionCode.toLowerCase(),
    );
    if (duplicateCombo) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'VARIANT_COMBINATION_EXISTS',
        message: `Variant combination (${dto.size}, ${editionCode}) already exists on this product.`,
      });
    }

    const skuConflict = await this.prisma.productVariant.findUnique({
      where: { sku: normalizedSku },
      select: { id: true },
    });
    if (skuConflict) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'SKU_ALREADY_EXISTS',
        message: `SKU "${normalizedSku}" is already in use.`,
      });
    }

    const created = await this.prisma.productVariant.create({
      data: {
        id: dto.id?.trim() || `${productId}-${dto.size}-${randomUUID().slice(0, 6)}`,
        productId,
        sku: normalizedSku,
        size: dto.size,
        editionCode,
        barcode: (dto.barcode ?? '').trim(),
        priceOverrideTzs: dto.price ?? null,
        compareAtPriceOverrideTzs: dto.compareAtPrice ?? null,
        costOverrideTzs: canViewCost ? (dto.cost ?? null) : null,
        weightGrams: dto.weightGrams ?? null,
        active: dto.active ?? true,
        tracked: dto.tracked ?? false,
        lowStockThreshold: dto.threshold ?? 4,
        reorderQuantity: dto.reorderQuantity ?? 10,
        stockPolicy: dto.stockPolicy ?? 'deny',
        personalizationEligible: dto.personalizationEligible ?? true,
        position: product.variants.length,
      },
    });

    await this.audit.record({
      eventType: 'variant.created',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'product_variant',
      targetId: created.id,
      targetLabel: `${product.name} (${created.size})`,
      description: `Created variant ${created.sku}`,
      outcome: 'success',
      requestId,
    });

    return {
      id: created.id,
      size: created.size,
      editionCode: created.editionCode,
      sku: created.sku,
      barcode: created.barcode,
      price: created.priceOverrideTzs,
      compareAtPrice: created.compareAtPriceOverrideTzs,
      ...(canViewCost ? { cost: created.costOverrideTzs } : {}),
      quantity: null,
      threshold: created.lowStockThreshold ?? 4,
      tracked: created.tracked,
      active: created.active,
    };
  }

  async updateProductVariant(
    productId: string,
    variantId: string,
    dto: PatchProductVariantDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const existing = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId },
      include: { product: { select: { name: true, basePriceTzs: true } } },
    });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'VARIANT_NOT_FOUND',
        message: 'Product variant not found.',
      });
    }

    const canViewCost = this.hasPerm(staff, 'products.view_cost');
    const canManagePricing = this.hasPerm(staff, 'products.manage_pricing');
    if ((dto.price !== undefined || dto.compareAtPrice !== undefined) && !canManagePricing) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'MISSING_PRICING_PERMISSION',
        message: 'Permission "products.manage_pricing" is required to modify variant prices.',
      });
    }

    const nextSku = dto.sku !== undefined ? normalizeSku(dto.sku) : existing.sku;
    if (!isValidSku(nextSku)) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_SKU',
        message: `Invalid SKU "${dto.sku}".`,
      });
    }
    if (nextSku !== existing.sku) {
      const skuConflict = await this.prisma.productVariant.findFirst({
        where: { sku: nextSku, id: { not: variantId } },
        select: { id: true },
      });
      if (skuConflict) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'SKU_ALREADY_EXISTS',
          message: `SKU "${nextSku}" is already in use.`,
        });
      }
    }

    const nextSize = dto.size ?? existing.size;
    const nextEdition = dto.editionCode?.trim() ?? existing.editionCode;
    const comboConflict = await this.prisma.productVariant.findFirst({
      where: {
        productId,
        size: nextSize,
        editionCode: nextEdition,
        id: { not: variantId },
      },
      select: { id: true },
    });
    if (comboConflict) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'VARIANT_COMBINATION_EXISTS',
        message: `Variant combination (${nextSize}, ${nextEdition}) already exists on this product.`,
      });
    }

    const nextActive = dto.active ?? existing.active;
    const updated = await this.prisma.productVariant.update({
      where: { id: variantId },
      data: {
        sku: nextSku,
        size: nextSize,
        editionCode: nextEdition,
        ...(dto.barcode !== undefined ? { barcode: dto.barcode.trim() } : {}),
        ...(dto.price !== undefined ? { priceOverrideTzs: dto.price } : {}),
        ...(dto.compareAtPrice !== undefined
          ? { compareAtPriceOverrideTzs: dto.compareAtPrice }
          : {}),
        ...(dto.cost !== undefined && canViewCost ? { costOverrideTzs: dto.cost } : {}),
        ...(dto.weightGrams !== undefined ? { weightGrams: dto.weightGrams } : {}),
        active: nextActive,
        ...(dto.tracked !== undefined ? { tracked: dto.tracked } : {}),
        ...(dto.threshold !== undefined ? { lowStockThreshold: dto.threshold } : {}),
        ...(dto.reorderQuantity !== undefined ? { reorderQuantity: dto.reorderQuantity } : {}),
        ...(dto.stockPolicy !== undefined ? { stockPolicy: dto.stockPolicy } : {}),
        archivedAt: nextActive ? null : (existing.archivedAt ?? new Date()),
      },
      include: {
        balances: { where: { verified: true, location: { active: true } } },
      },
    });

    await this.audit.record({
      eventType: !nextActive && existing.active ? 'variant.archived' : 'variant.updated',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'product_variant',
      targetId: updated.id,
      targetLabel: `${existing.product.name} (${updated.size})`,
      description: `Updated variant ${updated.sku}`,
      outcome: 'success',
      requestId,
    });

    const computedQty =
      updated.tracked && updated.balances.length > 0
        ? updated.balances.reduce(
            (sum, b) => sum + computeAvailableStock(b.onHand, b.reserved, b.unavailable),
            0,
          )
        : null;

    return {
      id: updated.id,
      size: updated.size,
      editionCode: updated.editionCode,
      sku: updated.sku,
      barcode: updated.barcode,
      price: updated.priceOverrideTzs,
      compareAtPrice: updated.compareAtPriceOverrideTzs,
      ...(canViewCost ? { cost: updated.costOverrideTzs } : {}),
      quantity: computedQty,
      threshold: updated.lowStockThreshold ?? 4,
      tracked: updated.tracked,
      active: updated.active,
    };
  }

  // ==================== BULK OPERATIONS ====================

  async executeBulkOperation(
    dto: BulkProductsOperationDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const uniqueIds = [...new Set(dto.productIds)];
    if (uniqueIds.length === 0) {
      return { succeeded: [], failed: [] };
    }

    if (dto.action === 'archive' && !this.hasPerm(staff, 'products.archive')) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'MISSING_ARCHIVE_PERMISSION',
        message: 'Permission "products.archive" is required for bulk archival.',
      });
    }
    if (dto.action === 'assign-collection' && !this.hasPerm(staff, 'collections.manage')) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'MISSING_COLLECTION_PERMISSION',
        message: 'Permission "collections.manage" is required to assign collections.',
      });
    }

    const succeeded: string[] = [];
    const failed: Array<{ productId: string; error: string }> = [];

    if (dto.action === 'assign-collection') {
      if (!dto.collectionId) {
        throw new ApplicationException({
          status: HttpStatus.BAD_REQUEST,
          code: 'COLLECTION_ID_REQUIRED',
          message: 'collectionId is required for "assign-collection" bulk action.',
        });
      }
      const collection = await this.prisma.collection.findUnique({
        where: { id: dto.collectionId },
        include: { products: { orderBy: { position: 'asc' } } },
      });
      if (!collection || collection.type !== 'manual') {
        throw new ApplicationException({
          status: HttpStatus.BAD_REQUEST,
          code: 'MANUAL_COLLECTION_REQUIRED',
          message: 'Products can only be manually assigned to a manual collection.',
        });
      }

      let nextPos = collection.products.length;
      for (const productId of uniqueIds) {
        const prod = await this.prisma.product.findUnique({
          where: { id: productId },
          select: { id: true },
        });
        if (!prod) {
          failed.push({ productId, error: 'Product not found.' });
          continue;
        }
        await this.prisma.collectionProduct.upsert({
          where: { collectionId_productId: { collectionId: collection.id, productId } },
          update: {},
          create: { collectionId: collection.id, productId, position: nextPos },
        });
        nextPos += 1;
        succeeded.push(productId);
      }
      return { succeeded, failed };
    }

    for (const productId of uniqueIds) {
      try {
        if (dto.action === 'publish') {
          await this.publishProduct(productId, staff, requestId);
        } else if (dto.action === 'unpublish') {
          await this.unpublishProduct(productId, staff, requestId);
        } else if (dto.action === 'archive') {
          await this.archiveProduct(productId, staff, requestId);
        } else if (dto.action === 'set-featured') {
          await this.updateProduct(productId, { featured: dto.featured ?? true }, staff, requestId);
        }
        succeeded.push(productId);
      } catch (err: unknown) {
        failed.push({
          productId,
          error: err instanceof Error ? err.message : 'Operation failed.',
        });
      }
    }

    return { succeeded, failed };
  }

  // ==================== CSV IMPORT & EXPORT ====================

  private parseCsvLines(csvText: string): string[][] {
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentCell = '';
    let inQuotes = false;

    for (let i = 0; i < csvText.length; i += 1) {
      const ch = csvText[i]!;
      const next = csvText[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          currentCell += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          currentCell += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && next === '\n') i += 1;
        currentRow.push(currentCell.trim());
        if (currentRow.some(c => c.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
    currentRow.push(currentCell.trim());
    if (currentRow.some(c => c.length > 0)) {
      rows.push(currentRow);
    }
    return rows;
  }

  async previewOrApplyCsvImport(
    csvText: string,
    mode: 'dry-run' | 'apply',
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const parsedRows = this.parseCsvLines(csvText);
    if (parsedRows.length < 2) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'CSV_EMPTY',
        message: 'CSV file must include a header row and at least one product row.',
      });
    }
    if (parsedRows.length - 1 > 500) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'CSV_ROW_LIMIT_EXCEEDED',
        message: 'CSV import is capped at 500 product rows per batch.',
      });
    }

    const requiredHeaders = ['slug', 'name', 'category', 'season', 'brand', 'price_tzs', 'sizes'];
    const header = parsedRows[0]!.map(h => h.toLowerCase());
    const missingHeaders = requiredHeaders.filter(h => !header.includes(h));
    if (missingHeaders.length > 0) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'CSV_INVALID_HEADERS',
        message: `Missing required CSV headers: ${missingHeaders.join(', ')}`,
        details: missingHeaders.map(field => ({
          field,
          message: 'Required CSV header is missing.',
        })),
      });
    }

    if (header.includes('stock') || header.includes('quantity') || header.includes('on_hand')) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'CSV_STOCK_IMPORT_FORBIDDEN',
        message:
          'Ordinary product CSV imports cannot import stock quantities. Use explicit inventory opening-balance or receipt adjustments.',
      });
    }

    const idxOf = (col: string) => header.indexOf(col);
    const [teams, brands, existingProducts, existingVariants] = await Promise.all([
      this.prisma.team.findMany({ select: { id: true, slug: true } }),
      this.prisma.brand.findMany({ select: { id: true, slug: true } }),
      this.prisma.product.findMany({ select: { id: true, slug: true } }),
      this.prisma.productVariant.findMany({ select: { sku: true, productId: true } }),
    ]);

    const teamMap = new Map<string, string>();
    for (const t of teams) {
      teamMap.set(t.id.toLowerCase(), t.id);
      teamMap.set(t.slug.toLowerCase(), t.id);
    }
    const brandMap = new Map<string, string>();
    for (const b of brands) {
      brandMap.set(b.id.toLowerCase(), b.id);
      brandMap.set(b.slug.toLowerCase(), b.id);
    }
    const existingBySlug = new Map(existingProducts.map(p => [p.slug, p.id]));
    const existingSkuOwner = new Map(existingVariants.map(v => [v.sku, v.productId]));

    const seenSlugsInFile = new Set<string>();
    const seenSkusInFile = new Set<string>();
    const rowErrors: Array<{ rowNumber: number; slug: string; errors: string[] }> = [];
    const validPlans: Array<{
      rowNumber: number;
      action: 'create' | 'update';
      existingId?: string;
      dto: CreateOrUpdateProductDto;
    }> = [];

    for (let r = 1; r < parsedRows.length; r += 1) {
      const cols = parsedRows[r]!;
      const rowNumber = r + 1;
      const getCol = (name: string) => {
        const idx = idxOf(name);
        return idx >= 0 ? (cols[idx] ?? '').trim() : '';
      };

      const rawSlug = normalizeCatalogueSlug(getCol('slug'));
      const name = getCol('name');
      const category = getCol('category') || 'club';
      const jerseyType = getCol('jersey_type') || 'home';
      const season = getCol('season');
      const edition = getCol('edition') || 'Home jersey';
      const brandRef = getCol('brand').toLowerCase();
      const teamRef = getCol('team').toLowerCase();
      const priceRaw = Number(getCol('price_tzs'));
      const description = getCol('description') || `${season} ${name} ${edition}`;
      const sizesRaw = getCol('sizes')
        .split(/[|;/\s]+/)
        .map(s => s.trim().toUpperCase())
        .filter(Boolean);

      const errs: string[] = [];
      if (!isValidCatalogueSlug(rawSlug)) errs.push('Invalid slug.');
      if (seenSlugsInFile.has(rawSlug)) errs.push(`Duplicate slug "${rawSlug}" in CSV file.`);
      seenSlugsInFile.add(rawSlug);

      if (!name) errs.push('Name is required.');
      if (!['club', 'national', 'retro', 'training'].includes(category)) {
        errs.push(`Invalid category "${category}".`);
      }
      if (!isValidSeasonLabel(season)) errs.push(`Invalid season "${season}".`);

      const resolvedBrandId = brandMap.get(brandRef) ?? null;
      if (!resolvedBrandId) errs.push(`Unknown brand "${getCol('brand')}".`);

      const resolvedTeamId = teamRef ? (teamMap.get(teamRef) ?? null) : null;
      if (teamRef && !resolvedTeamId) errs.push(`Unknown team "${getCol('team')}".`);

      if (!Number.isSafeInteger(priceRaw) || priceRaw <= 0) {
        errs.push('price_tzs must be a positive integer.');
      }

      const validSizeSet = new Set<string>(sizes);
      if (sizesRaw.length === 0 || sizesRaw.some(s => !validSizeSet.has(s))) {
        errs.push(`Invalid sizes "${getCol('sizes')}". Use e.g. S|M|L|XL.`);
      }

      const existingProductId = existingBySlug.get(rawSlug);
      const variants: ProductVariantInputDto[] = [];
      for (const sz of sizesRaw) {
        const sku = normalizeSku(`${rawSlug}-${sz}`);
        if (seenSkusInFile.has(sku)) {
          errs.push(`Duplicate SKU "${sku}" in CSV.`);
        }
        seenSkusInFile.add(sku);
        const ownerProd = existingSkuOwner.get(sku);
        if (ownerProd && ownerProd !== existingProductId) {
          errs.push(`SKU "${sku}" already belongs to another product.`);
        }
        variants.push({
          size: sz as Size,
          sku,
          active: true,
          tracked: false,
        });
      }

      if (errs.length > 0) {
        rowErrors.push({ rowNumber, slug: rawSlug, errors: errs });
      } else {
        validPlans.push({
          rowNumber,
          action: existingProductId ? 'update' : 'create',
          existingId: existingProductId,
          dto: {
            id: existingProductId ?? rawSlug,
            slug: rawSlug,
            name,
            description,
            category,
            jerseyType,
            season,
            edition,
            brandId: resolvedBrandId,
            teamId: resolvedTeamId,
            price: priceRaw,
            status: 'draft',
            variants,
          },
        });
      }
    }

    if (mode === 'dry-run' || rowErrors.length > 0) {
      return {
        mode,
        applied: false,
        totalRows: parsedRows.length - 1,
        validCount: validPlans.length,
        createCount: validPlans.filter(p => p.action === 'create').length,
        updateCount: validPlans.filter(p => p.action === 'update').length,
        errorCount: rowErrors.length,
        rowErrors,
      };
    }

    let createdCount = 0;
    let updatedCount = 0;
    for (const plan of validPlans) {
      if (plan.action === 'update' && plan.existingId) {
        await this.updateProduct(
          plan.existingId,
          {
            name: plan.dto.name,
            description: plan.dto.description,
            category: plan.dto.category,
            jerseyType: plan.dto.jerseyType,
            season: plan.dto.season,
            edition: plan.dto.edition,
            brandId: plan.dto.brandId,
            teamId: plan.dto.teamId,
            price: plan.dto.price,
            variants: plan.dto.variants,
          },
          staff,
          requestId,
        );
        updatedCount += 1;
      } else {
        await this.createProduct(plan.dto, staff, requestId);
        createdCount += 1;
      }
    }

    return {
      mode: 'apply',
      applied: true,
      totalRows: parsedRows.length - 1,
      validCount: validPlans.length,
      createCount: createdCount,
      updateCount: updatedCount,
      errorCount: 0,
      rowErrors: [],
    };
  }

  async exportProductsCsv(
    query: AdminCatalogueQueryDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ): Promise<string> {
    const canViewCost = this.hasPerm(staff, 'products.view_cost');
    const result = await this.listProducts({ ...query, page: 1, limit: 100 }, staff);

    const headers = [
      'id',
      'slug',
      'name',
      'status',
      'category',
      'jersey_type',
      'season',
      'edition',
      'team_id',
      'brand_id',
      'price_tzs',
      'compare_at_price_tzs',
      ...(canViewCost ? ['cost_tzs'] : []),
      'sizes',
      'skus',
    ];

    const lines = [formatCsvRow(headers)];
    for (const p of result.items) {
      lines.push(
        formatCsvRow([
          p.id,
          p.slug,
          p.name,
          p.status,
          p.category,
          p.jerseyType,
          p.season,
          p.edition,
          p.teamId,
          p.brandId,
          p.price,
          p.compareAtPrice ?? '',
          ...(canViewCost ? [p.cost ?? ''] : []),
          p.variants.map((v: { size: string }) => v.size).join('|'),
          p.variants.map((v: { sku: string }) => v.sku).join('|'),
        ]),
      );
    }

    await this.audit.record({
      eventType: 'products.exported',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'catalogue_export',
      targetId: 'products_csv',
      targetLabel: `Products CSV (${result.items.length} rows)`,
      description: `Exported ${result.items.length} products to CSV (costIncluded=${canViewCost})`,
      outcome: 'success',
      requestId,
    });

    return lines.join('\n');
  }

  // ==================== ADMIN WORKSPACE HYDRATION ====================

  async getAdminCatalogueWorkspace(staff: ResolvedAuthenticatedStaff['staff']) {
    const canViewCost = this.hasPerm(staff, 'products.view_cost');
    const [productsRows, teamsRes, leaguesRes, brandsRes, collectionsRes] = await Promise.all([
      this.prisma.product.findMany({
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take: 500,
        include: PRODUCT_INCLUDE,
      }),
      this.taxonomy.listTeams({ page: 1, limit: 100 }),
      this.taxonomy.listLeagues({ page: 1, limit: 100 }),
      this.taxonomy.listBrands({ page: 1, limit: 100 }),
      this.collections.listCollections({ page: 1, limit: 100 }),
    ]);

    return {
      revision: Date.now(),
      products: productsRows.map(row => this.formatManagedProduct(row, canViewCost, staff)),
      collections: collectionsRes.items,
      teams: teamsRes.items,
      leagues: leaguesRes.items,
      brands: brandsRes.items,
    };
  }

  formatManagedProduct(
    row: {
      id: string;
      slug: string;
      name: string;
      shortDescription: string;
      description: string;
      productType: string;
      category: string;
      jerseyType: string;
      edition: string;
      seasonLabel: string;
      teamId: string | null;
      brandId: string | null;
      fit: string;
      material: string;
      care: string;
      basePriceTzs: number;
      compareAtPriceTzs: number | null;
      costPriceTzs: number | null;
      status: string;
      visible: boolean;
      featured: boolean;
      tags: string[];
      seoTitle: string;
      seoDescription: string;
      createdAt: Date;
      updatedAt: Date;
      media: Array<{ mediaKey: string; altText: string; viewType: string }>;
      variants: Array<{
        id: string;
        size: string;
        editionCode: string;
        sku: string;
        barcode: string;
        priceOverrideTzs: number | null;
        compareAtPriceOverrideTzs: number | null;
        costOverrideTzs: number | null;
        weightGrams: number | null;
        reorderQuantity: number;
        stockPolicy: string;
        personalizationEligible: boolean;
        lowStockThreshold: number | null;
        tracked: boolean;
        active: boolean;
        balances: Array<{
          onHand: number;
          reserved: number;
          unavailable: number;
          verified: boolean;
          location: { code: string };
        }>;
      }>;
      personalization: {
        enabled: boolean;
        allowName: boolean;
        allowNumber: boolean;
        surchargeTzs: number;
        maxNameLength: number;
        minNumber: number;
        maxNumber: number;
        instructions: string;
      } | null;
      slugRedirects: Array<{ slug: string }>;
    },
    canViewCost: boolean,
    staff: ResolvedAuthenticatedStaff['staff'],
  ) {
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      shortDescription: row.shortDescription,
      description: row.description,
      type: row.productType,
      category: row.category,
      jerseyType: row.jerseyType,
      season: row.seasonLabel,
      edition: row.edition,
      status: row.status,
      visible: row.visible,
      featured: row.featured,
      price: row.basePriceTzs,
      compareAtPrice: row.compareAtPriceTzs,
      cost: canViewCost ? row.costPriceTzs : null,
      teamId: row.teamId ?? '',
      brandId: row.brandId ?? '',
      fit: row.fit,
      material: row.material,
      care: row.care,
      media: row.media.map(m => ({
        key: m.mediaKey,
        alt: m.altText,
        view: m.viewType,
      })),
      variants: row.variants.map(v => {
        const balances =
          staff.permissionsSet.has('inventory.read') && staff.locationScopeMode !== 'none'
            ? v.balances.filter(
                b =>
                  staff.locationScopeMode === 'all' ||
                  staff.assignedLocationCodes.includes(b.location.code),
              )
            : [];
        const hasVerified = balances.length > 0;
        const computedQuantity =
          v.tracked && hasVerified
            ? balances.reduce(
                (sum, b) => sum + computeAvailableStock(b.onHand, b.reserved, b.unavailable),
                0,
              )
            : null;
        return {
          id: v.id,
          size: v.size,
          editionCode: v.editionCode,
          sku: v.sku,
          barcode: v.barcode,
          price: v.priceOverrideTzs,
          compareAtPrice: v.compareAtPriceOverrideTzs,
          weightGrams: v.weightGrams,
          reorderQuantity: v.reorderQuantity,
          stockPolicy: v.stockPolicy,
          personalizationEligible: v.personalizationEligible,
          ...(canViewCost ? { cost: v.costOverrideTzs } : {}),
          quantity: computedQuantity,
          threshold: v.lowStockThreshold ?? 4,
          tracked: v.tracked,
          active: v.active,
        };
      }),
      personalization: row.personalization
        ? {
            enabled: row.personalization.enabled,
            allowName: row.personalization.allowName,
            allowNumber: row.personalization.allowNumber,
            fee: row.personalization.surchargeTzs,
            maxNameLength: row.personalization.maxNameLength,
            minNumber: row.personalization.minNumber,
            maxNumber: row.personalization.maxNumber,
            instructions: row.personalization.instructions,
          }
        : {
            enabled: false,
            allowName: true,
            allowNumber: true,
            fee: 5000,
            maxNameLength: 14,
            minNumber: 0,
            maxNumber: 99,
            instructions: '',
          },
      tags: row.tags,
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      aliases: row.slugRedirects.map(r => r.slug),
    };
  }
}
