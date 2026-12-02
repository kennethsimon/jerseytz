import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { isValidCatalogueSlug, isValidSeasonLabel, normalizeCatalogueSlug } from '@jerseytz/domain';
import { ApplicationException } from '../../../common/exceptions/application.exception.js';
import type { ResolvedAuthenticatedStaff } from '../../sessions/staff-session.service.js';
import { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import { SecurityAuditService } from '../../security-audit/security-audit.service.js';
import type {
  AdminCatalogueQueryDto,
  CatalogueMediaRefDto,
  UpsertBrandDto,
  UpsertLeagueDto,
  UpsertSeasonDto,
  UpsertTeamDto,
} from '../dto/catalogue.dto.js';

@Injectable()
export class TaxonomyService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  private async resolveMediaRef(ref?: CatalogueMediaRefDto | null): Promise<{
    mediaId: string | null;
    key: string | null;
    alt: string;
  }> {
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
      select: { id: true, publicPath: true, altText: true },
    });

    return {
      mediaId: asset?.id ?? null,
      key: cleanKey,
      alt: (ref.alt ?? asset?.altText ?? '').trim(),
    };
  }

  private ensureValidSlug(rawSlug: string | undefined, fallbackName: string): string {
    const slug = normalizeCatalogueSlug(rawSlug?.trim() || fallbackName);
    if (!isValidCatalogueSlug(slug)) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_SLUG',
        message: 'A valid URL slug (2–120 lowercase alphanumeric/hyphen characters) is required.',
      });
    }
    return slug;
  }

  // ==================== LEAGUES ====================

  async listLeagues(query: AdminCatalogueQueryDto) {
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
              { country: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.league.findMany({
        where,
        orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          _count: { select: { primaryTeams: true, teamMemberships: true } },
        },
      }),
      this.prisma.league.count({ where }),
    ]);

    return {
      items: rows.map(row => this.formatLeague(row)),
      total,
      page,
      pageSize,
    };
  }

  async getLeague(id: string) {
    const row = await this.prisma.league.findUnique({
      where: { id },
      include: {
        _count: { select: { primaryTeams: true, teamMemberships: true } },
      },
    });
    if (!row) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'LEAGUE_NOT_FOUND',
        message: 'League not found.',
      });
    }
    return this.formatLeague(row);
  }

  async createLeague(
    dto: UpsertLeagueDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const slug = this.ensureValidSlug(dto.slug, dto.name);
    const id = dto.id?.trim() || slug || randomUUID();
    const media = await this.resolveMediaRef(dto.image);

    const conflict = await this.prisma.league.findFirst({
      where: { OR: [{ id }, { slug }] },
      select: { id: true },
    });
    if (conflict) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'LEAGUE_SLUG_CONFLICT',
        message: `A league with slug "${slug}" already exists.`,
      });
    }

    const created = await this.prisma.league.create({
      data: {
        id,
        slug,
        name: dto.name.trim(),
        country: (dto.country ?? '').trim(),
        competitionType: dto.competitionType ?? 'domestic_league',
        description: (dto.description ?? '').trim(),
        displayOrder: dto.order ?? 0,
        status: dto.status ?? 'active',
        logoMediaId: media.mediaId,
        logoKey: media.key,
        logoAlt: media.alt,
      },
      include: { _count: { select: { primaryTeams: true, teamMemberships: true } } },
    });

    await this.audit.record({
      eventType: 'league.created',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'league',
      targetId: created.id,
      targetLabel: created.name,
      description: `Created league "${created.name}"`,
      outcome: 'success',
      requestId,
    });

    return this.formatLeague(created);
  }

  async updateLeague(
    id: string,
    dto: Partial<UpsertLeagueDto>,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const existing = await this.prisma.league.findUnique({ where: { id } });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'LEAGUE_NOT_FOUND',
        message: 'League not found.',
      });
    }

    const slug =
      dto.slug !== undefined || dto.name !== undefined
        ? this.ensureValidSlug(dto.slug ?? existing.slug, dto.name ?? existing.name)
        : existing.slug;

    if (slug !== existing.slug) {
      const conflict = await this.prisma.league.findFirst({
        where: { slug, id: { not: id } },
        select: { id: true },
      });
      if (conflict) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'LEAGUE_SLUG_CONFLICT',
          message: `Slug "${slug}" is already used by another league.`,
        });
      }
    }

    const media = dto.image !== undefined ? await this.resolveMediaRef(dto.image) : undefined;
    const nextStatus = dto.status ?? existing.status;

    const updated = await this.prisma.league.update({
      where: { id },
      data: {
        slug,
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.country !== undefined ? { country: dto.country.trim() } : {}),
        ...(dto.competitionType !== undefined ? { competitionType: dto.competitionType } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.order !== undefined ? { displayOrder: dto.order } : {}),
        status: nextStatus,
        archivedAt: nextStatus === 'archived' ? (existing.archivedAt ?? new Date()) : null,
        ...(media !== undefined
          ? { logoMediaId: media.mediaId, logoKey: media.key, logoAlt: media.alt }
          : {}),
      },
      include: { _count: { select: { primaryTeams: true, teamMemberships: true } } },
    });

    await this.audit.record({
      eventType: nextStatus === 'archived' ? 'league.archived' : 'league.updated',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'league',
      targetId: updated.id,
      targetLabel: updated.name,
      description: `Updated league "${updated.name}" (${updated.status})`,
      outcome: 'success',
      requestId,
    });

    return this.formatLeague(updated);
  }

  async deleteLeague(id: string, staff: ResolvedAuthenticatedStaff['staff'], requestId?: string) {
    const existing = await this.prisma.league.findUnique({
      where: { id },
      include: { _count: { select: { primaryTeams: true, teamMemberships: true } } },
    });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'LEAGUE_NOT_FOUND',
        message: 'League not found.',
      });
    }
    const depCount = Math.max(existing._count.primaryTeams, existing._count.teamMemberships);
    if (depCount > 0) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'ENTITY_REFERENCED',
        message: `Cannot delete league "${existing.name}" because ${depCount} team(s) reference it. Archive the league instead.`,
        details: [{ field: 'teamCount', message: String(depCount) }],
      });
    }

    await this.prisma.league.delete({ where: { id } });
    await this.audit.record({
      eventType: 'league.deleted',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'league',
      targetId: id,
      targetLabel: existing.name,
      description: `Deleted unused league "${existing.name}"`,
      outcome: 'success',
      requestId,
    });
    return { deleted: true, id };
  }

  private formatLeague(row: {
    id: string;
    slug: string;
    name: string;
    country: string;
    competitionType: string;
    description: string;
    displayOrder: number;
    status: string;
    logoKey: string | null;
    logoAlt: string;
    updatedAt: Date;
    _count?: { primaryTeams: number; teamMemberships: number };
  }) {
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      country: row.country,
      competitionType: row.competitionType,
      description: row.description,
      order: row.displayOrder,
      status: row.status,
      updatedAt: row.updatedAt.toISOString(),
      ...(row.logoKey ? { image: { key: row.logoKey, alt: row.logoAlt } } : {}),
      teamCount: Math.max(row._count?.primaryTeams ?? 0, row._count?.teamMemberships ?? 0),
    };
  }

  // ==================== BRANDS ====================

  async listBrands(query: AdminCatalogueQueryDto) {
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

    const [rows, total] = await Promise.all([
      this.prisma.brand.findMany({
        where,
        orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { _count: { select: { products: true } } },
      }),
      this.prisma.brand.count({ where }),
    ]);

    return {
      items: rows.map(row => this.formatBrand(row)),
      total,
      page,
      pageSize,
    };
  }

  async getBrand(id: string) {
    const row = await this.prisma.brand.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });
    if (!row) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'BRAND_NOT_FOUND',
        message: 'Brand not found.',
      });
    }
    return this.formatBrand(row);
  }

  async createBrand(
    dto: UpsertBrandDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const slug = this.ensureValidSlug(dto.slug, dto.name);
    const id = dto.id?.trim() || slug || randomUUID();
    const media = await this.resolveMediaRef(dto.image);

    const conflict = await this.prisma.brand.findFirst({
      where: { OR: [{ id }, { slug }] },
      select: { id: true },
    });
    if (conflict) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'BRAND_SLUG_CONFLICT',
        message: `A brand with slug "${slug}" already exists.`,
      });
    }

    const created = await this.prisma.brand.create({
      data: {
        id,
        slug,
        name: dto.name.trim(),
        description: (dto.description ?? '').trim(),
        website: (dto.website ?? '').trim(),
        displayOrder: dto.order ?? 0,
        visible: dto.visible ?? true,
        featured: dto.featured ?? false,
        status: dto.status ?? 'active',
        logoMediaId: media.mediaId,
        logoKey: media.key,
        logoAlt: media.alt,
      },
      include: { _count: { select: { products: true } } },
    });

    await this.audit.record({
      eventType: 'brand.created',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'brand',
      targetId: created.id,
      targetLabel: created.name,
      description: `Created brand "${created.name}"`,
      outcome: 'success',
      requestId,
    });

    return this.formatBrand(created);
  }

  async updateBrand(
    id: string,
    dto: Partial<UpsertBrandDto>,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const existing = await this.prisma.brand.findUnique({ where: { id } });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'BRAND_NOT_FOUND',
        message: 'Brand not found.',
      });
    }

    const slug =
      dto.slug !== undefined || dto.name !== undefined
        ? this.ensureValidSlug(dto.slug ?? existing.slug, dto.name ?? existing.name)
        : existing.slug;
    if (slug !== existing.slug) {
      const conflict = await this.prisma.brand.findFirst({
        where: { slug, id: { not: id } },
        select: { id: true },
      });
      if (conflict) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'BRAND_SLUG_CONFLICT',
          message: `Slug "${slug}" is already used by another brand.`,
        });
      }
    }

    const media = dto.image !== undefined ? await this.resolveMediaRef(dto.image) : undefined;
    const nextStatus = dto.status ?? existing.status;

    const updated = await this.prisma.brand.update({
      where: { id },
      data: {
        slug,
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.website !== undefined ? { website: dto.website.trim() } : {}),
        ...(dto.order !== undefined ? { displayOrder: dto.order } : {}),
        ...(dto.visible !== undefined ? { visible: dto.visible } : {}),
        ...(dto.featured !== undefined ? { featured: dto.featured } : {}),
        status: nextStatus,
        archivedAt: nextStatus === 'archived' ? (existing.archivedAt ?? new Date()) : null,
        ...(media !== undefined
          ? { logoMediaId: media.mediaId, logoKey: media.key, logoAlt: media.alt }
          : {}),
      },
      include: { _count: { select: { products: true } } },
    });

    await this.audit.record({
      eventType: nextStatus === 'archived' ? 'brand.archived' : 'brand.updated',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'brand',
      targetId: updated.id,
      targetLabel: updated.name,
      description: `Updated brand "${updated.name}" (${updated.status})`,
      outcome: 'success',
      requestId,
    });

    return this.formatBrand(updated);
  }

  async deleteBrand(id: string, staff: ResolvedAuthenticatedStaff['staff'], requestId?: string) {
    const existing = await this.prisma.brand.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'BRAND_NOT_FOUND',
        message: 'Brand not found.',
      });
    }
    if (existing._count.products > 0) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'ENTITY_REFERENCED',
        message: `Cannot delete brand "${existing.name}" because ${existing._count.products} product(s) reference it. Archive the brand instead.`,
        details: [{ field: 'productCount', message: String(existing._count.products) }],
      });
    }
    await this.prisma.brand.delete({ where: { id } });
    await this.audit.record({
      eventType: 'brand.deleted',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'brand',
      targetId: id,
      targetLabel: existing.name,
      description: `Deleted unused brand "${existing.name}"`,
      outcome: 'success',
      requestId,
    });
    return { deleted: true, id };
  }

  private formatBrand(row: {
    id: string;
    slug: string;
    name: string;
    description: string;
    website: string;
    displayOrder: number;
    visible: boolean;
    featured: boolean;
    status: string;
    logoKey: string | null;
    logoAlt: string;
    updatedAt: Date;
    _count?: { products: number };
  }) {
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      website: row.website,
      order: row.displayOrder,
      visible: row.visible,
      featured: row.featured,
      status: row.status,
      updatedAt: row.updatedAt.toISOString(),
      ...(row.logoKey ? { image: { key: row.logoKey, alt: row.logoAlt } } : {}),
      productCount: row._count?.products ?? 0,
    };
  }

  // ==================== TEAMS (CLUBS & NATIONAL TEAMS) ====================

  async listTeams(query: AdminCatalogueQueryDto) {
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
              { country: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.team.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          competitions: { select: { leagueId: true, isPrimary: true } },
          _count: { select: { products: true } },
        },
      }),
      this.prisma.team.count({ where }),
    ]);

    return {
      items: rows.map(row => this.formatTeam(row)),
      total,
      page,
      pageSize,
    };
  }

  async getTeam(id: string) {
    const row = await this.prisma.team.findUnique({
      where: { id },
      include: {
        competitions: { select: { leagueId: true, isPrimary: true } },
        _count: { select: { products: true } },
      },
    });
    if (!row) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'TEAM_NOT_FOUND',
        message: 'Team not found.',
      });
    }
    return this.formatTeam(row);
  }

  private async resolveTeamLeagueLinks(
    teamType: 'club' | 'national',
    primaryLeagueId?: string | null,
    competitionIds?: string[],
  ): Promise<{ primaryId: string | null; allLeagueIds: string[] }> {
    const normalizedPrimary = primaryLeagueId?.trim() || null;
    const combined = new Set<string>();
    if (normalizedPrimary) combined.add(normalizedPrimary);
    for (const cid of competitionIds ?? []) {
      const trimmed = cid.trim();
      if (trimmed) combined.add(trimmed);
    }

    if (teamType === 'national' && !competitionIds?.length) {
      return { primaryId: null, allLeagueIds: [] };
    }

    const ids = [...combined];
    if (ids.length > 0) {
      const found = await this.prisma.league.findMany({
        where: { id: { in: ids } },
        select: { id: true },
      });
      if (found.length !== ids.length) {
        throw new ApplicationException({
          status: HttpStatus.BAD_REQUEST,
          code: 'INVALID_LEAGUE_REFERENCE',
          message: 'One or more referenced leagues/competitions do not exist.',
        });
      }
    }
    return { primaryId: normalizedPrimary ?? ids[0] ?? null, allLeagueIds: ids };
  }

  async createTeam(
    dto: UpsertTeamDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const slug = this.ensureValidSlug(dto.slug, dto.name);
    const id = dto.id?.trim() || slug || randomUUID();
    const media = await this.resolveMediaRef(dto.image);
    const { primaryId, allLeagueIds } = await this.resolveTeamLeagueLinks(
      dto.type,
      dto.leagueId,
      dto.competitionIds,
    );

    const conflict = await this.prisma.team.findFirst({
      where: { OR: [{ id }, { slug }] },
      select: { id: true },
    });
    if (conflict) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'TEAM_SLUG_CONFLICT',
        message: `A team with slug "${slug}" already exists.`,
      });
    }

    const created = await this.prisma.executeTransaction(async tx => {
      const team = await tx.team.create({
        data: {
          id,
          slug,
          name: dto.name.trim(),
          shortName: (dto.shortName ?? '').trim(),
          type: dto.type,
          country: (dto.country ?? '').trim(),
          primaryLeagueId: primaryId,
          primaryColour: (dto.primaryColour ?? '').trim(),
          secondaryColour: (dto.secondaryColour ?? '').trim(),
          description: (dto.description ?? '').trim(),
          featured: dto.featured ?? false,
          status: dto.status ?? 'active',
          crestMediaId: media.mediaId,
          crestKey: media.key,
          crestAlt: media.alt,
        },
      });
      if (allLeagueIds.length > 0) {
        await tx.teamLeague.createMany({
          data: allLeagueIds.map(leagueId => ({
            teamId: team.id,
            leagueId,
            isPrimary: leagueId === primaryId,
          })),
        });
      }
      return tx.team.findUniqueOrThrow({
        where: { id: team.id },
        include: {
          competitions: { select: { leagueId: true, isPrimary: true } },
          _count: { select: { products: true } },
        },
      });
    });

    await this.audit.record({
      eventType: 'team.created',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'team',
      targetId: created.id,
      targetLabel: created.name,
      description: `Created ${created.type} team "${created.name}"`,
      outcome: 'success',
      requestId,
    });

    return this.formatTeam(created);
  }

  async updateTeam(
    id: string,
    dto: Partial<UpsertTeamDto>,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const existing = await this.prisma.team.findUnique({
      where: { id },
      include: { competitions: true },
    });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'TEAM_NOT_FOUND',
        message: 'Team not found.',
      });
    }

    const slug =
      dto.slug !== undefined || dto.name !== undefined
        ? this.ensureValidSlug(dto.slug ?? existing.slug, dto.name ?? existing.name)
        : existing.slug;
    if (slug !== existing.slug) {
      const conflict = await this.prisma.team.findFirst({
        where: { slug, id: { not: id } },
        select: { id: true },
      });
      if (conflict) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'TEAM_SLUG_CONFLICT',
          message: `Slug "${slug}" is already used by another team.`,
        });
      }
    }

    const nextType = dto.type ?? existing.type;
    const updateLeagueLinks = dto.leagueId !== undefined || dto.competitionIds !== undefined;
    const resolvedLeagues = updateLeagueLinks
      ? await this.resolveTeamLeagueLinks(
          nextType,
          dto.leagueId !== undefined ? dto.leagueId : existing.primaryLeagueId,
          dto.competitionIds ?? existing.competitions.map(c => c.leagueId),
        )
      : undefined;

    const media = dto.image !== undefined ? await this.resolveMediaRef(dto.image) : undefined;
    const nextStatus = dto.status ?? existing.status;

    const updated = await this.prisma.executeTransaction(async tx => {
      await tx.team.update({
        where: { id },
        data: {
          slug,
          type: nextType,
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.shortName !== undefined ? { shortName: dto.shortName.trim() } : {}),
          ...(dto.country !== undefined ? { country: dto.country.trim() } : {}),
          ...(resolvedLeagues !== undefined ? { primaryLeagueId: resolvedLeagues.primaryId } : {}),
          ...(dto.primaryColour !== undefined ? { primaryColour: dto.primaryColour.trim() } : {}),
          ...(dto.secondaryColour !== undefined
            ? { secondaryColour: dto.secondaryColour.trim() }
            : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
          ...(dto.featured !== undefined ? { featured: dto.featured } : {}),
          status: nextStatus,
          archivedAt: nextStatus === 'archived' ? (existing.archivedAt ?? new Date()) : null,
          ...(media !== undefined
            ? { crestMediaId: media.mediaId, crestKey: media.key, crestAlt: media.alt }
            : {}),
        },
      });

      if (resolvedLeagues !== undefined) {
        await tx.teamLeague.deleteMany({ where: { teamId: id } });
        if (resolvedLeagues.allLeagueIds.length > 0) {
          await tx.teamLeague.createMany({
            data: resolvedLeagues.allLeagueIds.map(leagueId => ({
              teamId: id,
              leagueId,
              isPrimary: leagueId === resolvedLeagues.primaryId,
            })),
          });
        }
      }

      return tx.team.findUniqueOrThrow({
        where: { id },
        include: {
          competitions: { select: { leagueId: true, isPrimary: true } },
          _count: { select: { products: true } },
        },
      });
    });

    await this.audit.record({
      eventType: nextStatus === 'archived' ? 'team.archived' : 'team.updated',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'team',
      targetId: updated.id,
      targetLabel: updated.name,
      description: `Updated team "${updated.name}" (${updated.status})`,
      outcome: 'success',
      requestId,
    });

    return this.formatTeam(updated);
  }

  async deleteTeam(id: string, staff: ResolvedAuthenticatedStaff['staff'], requestId?: string) {
    const existing = await this.prisma.team.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'TEAM_NOT_FOUND',
        message: 'Team not found.',
      });
    }
    if (existing._count.products > 0) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'ENTITY_REFERENCED',
        message: `Cannot delete team "${existing.name}" because ${existing._count.products} product(s) reference it. Archive the team instead.`,
        details: [{ field: 'productCount', message: String(existing._count.products) }],
      });
    }

    await this.prisma.team.delete({ where: { id } });
    await this.audit.record({
      eventType: 'team.deleted',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'team',
      targetId: id,
      targetLabel: existing.name,
      description: `Deleted unused team "${existing.name}"`,
      outcome: 'success',
      requestId,
    });
    return { deleted: true, id };
  }

  private formatTeam(row: {
    id: string;
    slug: string;
    name: string;
    shortName: string;
    type: 'club' | 'national';
    country: string;
    primaryLeagueId: string | null;
    primaryColour: string;
    secondaryColour: string;
    description: string;
    featured: boolean;
    status: string;
    crestKey: string | null;
    crestAlt: string;
    updatedAt: Date;
    competitions: Array<{ leagueId: string; isPrimary: boolean }>;
    _count?: { products: number };
  }) {
    const competitionIds = [
      ...new Set([
        ...(row.primaryLeagueId ? [row.primaryLeagueId] : []),
        ...row.competitions.map(c => c.leagueId),
      ]),
    ];
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      shortName: row.shortName,
      type: row.type,
      country: row.country,
      leagueId: row.primaryLeagueId ?? '',
      competitionIds,
      primaryColour: row.primaryColour,
      secondaryColour: row.secondaryColour,
      description: row.description,
      featured: row.featured,
      status: row.status,
      updatedAt: row.updatedAt.toISOString(),
      ...(row.crestKey ? { image: { key: row.crestKey, alt: row.crestAlt } } : {}),
      productCount: row._count?.products ?? 0,
    };
  }

  // ==================== SEASONS ====================

  async listSeasons() {
    const rows = await this.prisma.season.findMany({
      orderBy: [{ displayOrder: 'asc' }, { label: 'desc' }],
      include: { _count: { select: { products: true } } },
    });
    return rows.map(r => ({
      id: r.id,
      slug: r.slug,
      label: r.label,
      isRetro: r.isRetro,
      displayOrder: r.displayOrder,
      active: r.active,
      productCount: r._count.products,
    }));
  }

  async upsertSeason(
    dto: UpsertSeasonDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ) {
    const label = dto.label.trim();
    if (!isValidSeasonLabel(label)) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_SEASON_LABEL',
        message: 'Season label must be 1–40 valid characters (e.g. "2025/26", "2026", "Retro").',
      });
    }
    const slug = normalizeCatalogueSlug(label) || randomUUID();
    const isRetro = dto.isRetro ?? /retro|classic|vintage|legend/i.test(label);

    const record = await this.prisma.season.upsert({
      where: { label },
      update: {
        isRetro,
        ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
      create: {
        id: slug,
        slug,
        label,
        isRetro,
        displayOrder: dto.displayOrder ?? 0,
        active: dto.active ?? true,
      },
    });

    await this.audit.record({
      eventType: 'season.upserted',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'season',
      targetId: record.id,
      targetLabel: record.label,
      description: `Upserted season "${record.label}"`,
      outcome: 'success',
      requestId,
    });

    return record;
  }

  async ensureSeasonRecord(labelRaw: string): Promise<string> {
    const label = labelRaw.trim();
    const existing = await this.prisma.season.findUnique({
      where: { label },
      select: { id: true },
    });
    if (existing) return existing.id;
    const slug = normalizeCatalogueSlug(label) || randomUUID();
    const created = await this.prisma.season.upsert({
      where: { label },
      update: {},
      create: {
        id: slug,
        slug,
        label,
        isRetro: /retro|classic|vintage|legend/i.test(label),
      },
      select: { id: true },
    });
    return created.id;
  }
}
