import { randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Role, RoleKind } from '@prisma/client';
import type { Request } from 'express';
import {
  evaluateRoleDelegation,
  isValidPermissionId,
  normalizePermissionsWithDependencies,
  sanitizePlainText,
  type GranularPermission,
  type RoleType,
} from '@jerseytz/domain';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { SecurityAuditService } from '../security-audit/security-audit.service.js';
import type { ResolvedAuthenticatedStaff } from '../sessions/staff-session.service.js';
import type { CreateRoleDto, RoleResponseDto, UpdateRoleDto } from './roles.dto.js';

function mapKindToRoleType(kind: RoleKind): RoleType {
  if (kind === 'system_owner') return 'system-owner';
  if (kind === 'default_template') return 'default-template';
  return 'custom';
}

function slugifyRoleName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = randomBytes(3).toString('hex');
  return `role-custom-${base || 'role'}-${suffix}`;
}

@Injectable()
export class RolesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  private parseAndValidatePermissions(raw: readonly string[]): GranularPermission[] {
    const invalid = raw.filter(p => !isValidPermissionId(p));
    if (invalid.length > 0) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_PERMISSION_ID',
        message: `Unknown permission identifier(s): ${invalid.slice(0, 5).join(', ')}.`,
      });
    }
    return normalizePermissionsWithDependencies(raw as GranularPermission[]);
  }

  private projectRole(
    role: Role & {
      permissions: Array<{ permissionId: string }>;
      _count?: { staffAssignments: number };
    },
  ): RoleResponseDto {
    return {
      id: role.id,
      slug: role.slug,
      name: role.name,
      description: role.description,
      type: mapKindToRoleType(role.kind),
      protected: role.isProtected,
      archived: role.isArchived,
      locationScope: role.defaultLocationScope,
      permissions: role.permissions.map(rp => rp.permissionId),
      assignedStaffCount: role._count?.staffAssignments ?? 0,
      updatedAt: role.updatedAt.toISOString(),
    };
  }

  async listRoles(): Promise<RoleResponseDto[]> {
    const rows = await this.prisma.role.findMany({
      where: { isArchived: false },
      include: {
        permissions: { orderBy: { permissionId: 'asc' } },
        _count: {
          select: {
            staffAssignments: {
              where: { staff: { status: { not: 'disabled' } } },
            },
          },
        },
      },
      orderBy: [{ kind: 'asc' }, { name: 'asc' }],
    });

    return rows.map(row => this.projectRole(row));
  }

  async getRoleById(id: string): Promise<RoleResponseDto> {
    const row = await this.prisma.role.findUnique({
      where: { id },
      include: {
        permissions: { orderBy: { permissionId: 'asc' } },
        _count: {
          select: {
            staffAssignments: {
              where: { staff: { status: { not: 'disabled' } } },
            },
          },
        },
      },
    });
    if (!row || row.isArchived) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'ROLE_NOT_FOUND',
        message: 'Role not found.',
      });
    }
    return this.projectRole(row);
  }

  async createCustomRole(
    ctx: ResolvedAuthenticatedStaff,
    dto: CreateRoleDto,
    req: Request & RequestWithCorrelation,
  ): Promise<RoleResponseDto> {
    const name = sanitizePlainText(dto.name, 120);
    const description = sanitizePlainText(dto.description ?? '', 500);
    if (!name) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Role name is required.',
      });
    }

    const permissions = this.parseAndValidatePermissions(dto.permissions);
    const delegation = evaluateRoleDelegation(
      { isOwner: ctx.staff.isOwner, permissions: ctx.staff.permissionsSet },
      { type: 'custom', protected: false, permissions },
    );
    if (!delegation.allowed) {
      await this.audit.record({
        eventType: 'role.create.escalation_denied',
        category: 'security',
        actorType: 'staff',
        actorStaffId: ctx.staff.id,
        actorLabel: ctx.staff.fullName,
        actorRoleLabel: ctx.staff.primaryRoleName,
        targetType: 'role',
        targetLabel: name,
        description: 'Blocked privilege escalation attempt during custom role creation.',
        outcome: 'denied',
        reason: delegation.reason,
        requestId: req.correlationId ?? null,
        ipAddress: req.ip ?? null,
      });
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'PRIVILEGE_ESCALATION_DENIED',
        message: delegation.reason,
      });
    }

    const existingName = await this.prisma.role.findUnique({ where: { name } });
    if (existingName) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'ROLE_NAME_EXISTS',
        message: `A role named "${name}" already exists.`,
      });
    }

    const roleId = slugifyRoleName(name);
    const created = await this.prisma.executeTransaction(async tx => {
      const role = await tx.role.create({
        data: {
          id: roleId,
          slug: roleId,
          name,
          description,
          kind: 'custom',
          isProtected: false,
          isArchived: false,
          defaultLocationScope: dto.locationScope ?? 'selected',
          permissions: {
            create: permissions.map(permissionId => ({ permissionId })),
          },
        },
        include: {
          permissions: { orderBy: { permissionId: 'asc' } },
          _count: { select: { staffAssignments: true } },
        },
      });

      await this.audit.record(
        {
          eventType: 'role.created',
          category: 'staff',
          actorType: 'staff',
          actorStaffId: ctx.staff.id,
          actorLabel: ctx.staff.fullName,
          actorRoleLabel: ctx.staff.primaryRoleName,
          targetType: 'role',
          targetId: role.id,
          targetLabel: role.name,
          description: `Created custom role "${role.name}" with ${permissions.length} permission(s).`,
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: req.ip ?? null,
          metadata: { permissionsCount: permissions.length, permissions },
        },
        tx,
      );

      return role;
    });

    return this.projectRole(created);
  }

  async duplicateRole(
    ctx: ResolvedAuthenticatedStaff,
    sourceRoleId: string,
    customName: string | undefined,
    req: Request & RequestWithCorrelation,
  ): Promise<RoleResponseDto> {
    const source = await this.prisma.role.findUnique({
      where: { id: sourceRoleId },
      include: { permissions: true },
    });
    if (!source || source.isArchived) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'ROLE_NOT_FOUND',
        message: 'Source role not found.',
      });
    }

    const baseName = customName?.trim() || `${source.name} (Copy)`;
    return this.createCustomRole(
      ctx,
      {
        name: baseName,
        description: source.description,
        locationScope: source.defaultLocationScope,
        permissions: source.permissions.map(p => p.permissionId),
      },
      req,
    );
  }

  async updateRole(
    ctx: ResolvedAuthenticatedStaff,
    roleId: string,
    dto: UpdateRoleDto,
    req: Request & RequestWithCorrelation,
  ): Promise<RoleResponseDto> {
    const existing = await this.prisma.role.findUnique({
      where: { id: roleId },
      include: { permissions: true },
    });
    if (!existing || existing.isArchived) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'ROLE_NOT_FOUND',
        message: 'Role not found.',
      });
    }

    if (existing.kind === 'system_owner') {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'PROTECTED_ROLE_IMMUTABLE',
        message: 'The Store Owner system role is protected and cannot be modified.',
      });
    }

    const nextPermissions =
      dto.permissions !== undefined
        ? this.parseAndValidatePermissions(dto.permissions)
        : (existing.permissions.map(p => p.permissionId) as GranularPermission[]);

    const delegation = evaluateRoleDelegation(
      { isOwner: ctx.staff.isOwner, permissions: ctx.staff.permissionsSet },
      {
        type: mapKindToRoleType(existing.kind),
        protected: existing.isProtected,
        permissions: nextPermissions,
      },
    );
    if (!delegation.allowed) {
      await this.audit.record({
        eventType: 'role.update.escalation_denied',
        category: 'security',
        actorType: 'staff',
        actorStaffId: ctx.staff.id,
        actorLabel: ctx.staff.fullName,
        actorRoleLabel: ctx.staff.primaryRoleName,
        targetType: 'role',
        targetId: existing.id,
        targetLabel: existing.name,
        description: 'Blocked unauthorized modification or privilege escalation on role.',
        outcome: 'denied',
        reason: delegation.reason,
        requestId: req.correlationId ?? null,
        ipAddress: req.ip ?? null,
      });
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'PRIVILEGE_ESCALATION_DENIED',
        message: delegation.reason,
      });
    }

    const nextName = dto.name !== undefined ? sanitizePlainText(dto.name, 120) : existing.name;
    if (nextName !== existing.name) {
      const conflict = await this.prisma.role.findUnique({ where: { name: nextName } });
      if (conflict && conflict.id !== existing.id) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'ROLE_NAME_EXISTS',
          message: `A role named "${nextName}" already exists.`,
        });
      }
    }

    const updated = await this.prisma.executeTransaction(async tx => {
      if (dto.permissions !== undefined) {
        await tx.rolePermission.deleteMany({ where: { roleId: existing.id } });
        if (nextPermissions.length > 0) {
          await tx.rolePermission.createMany({
            data: nextPermissions.map(permissionId => ({
              roleId: existing.id,
              permissionId,
            })),
          });
        }
      }

      const role = await tx.role.update({
        where: { id: existing.id },
        data: {
          name: nextName,
          ...(dto.description !== undefined
            ? { description: sanitizePlainText(dto.description, 500) }
            : {}),
          ...(dto.locationScope !== undefined ? { defaultLocationScope: dto.locationScope } : {}),
        },
        include: {
          permissions: { orderBy: { permissionId: 'asc' } },
          _count: { select: { staffAssignments: true } },
        },
      });

      await this.audit.record(
        {
          eventType: 'role.updated',
          category: 'staff',
          actorType: 'staff',
          actorStaffId: ctx.staff.id,
          actorLabel: ctx.staff.fullName,
          actorRoleLabel: ctx.staff.primaryRoleName,
          targetType: 'role',
          targetId: role.id,
          targetLabel: role.name,
          description: `Updated role "${role.name}" (${nextPermissions.length} permission(s)).`,
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: req.ip ?? null,
          metadata: {
            beforePermissionsCount: existing.permissions.length,
            afterPermissionsCount: nextPermissions.length,
          },
        },
        tx,
      );

      return role;
    });

    return this.projectRole(updated);
  }

  async deleteCustomRole(
    ctx: ResolvedAuthenticatedStaff,
    roleId: string,
    req: Request & RequestWithCorrelation,
  ): Promise<void> {
    const existing = await this.prisma.role.findUnique({
      where: { id: roleId },
      include: {
        _count: {
          select: {
            staffAssignments: true,
            invitations: { where: { status: 'pending' } },
          },
        },
      },
    });

    if (!existing || existing.isArchived) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'ROLE_NOT_FOUND',
        message: 'Role not found.',
      });
    }

    if (existing.kind !== 'custom' || existing.isProtected) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'PROTECTED_ROLE_IMMUTABLE',
        message: 'System and default template roles cannot be deleted.',
      });
    }

    if (existing._count.staffAssignments > 0 || existing._count.invitations > 0) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'ROLE_IN_USE',
        message:
          'Cannot delete a role that is currently assigned to staff members or pending invitations.',
      });
    }

    await this.prisma.executeTransaction(async tx => {
      await tx.role.delete({ where: { id: existing.id } });
      await this.audit.record(
        {
          eventType: 'role.deleted',
          category: 'staff',
          actorType: 'staff',
          actorStaffId: ctx.staff.id,
          actorLabel: ctx.staff.fullName,
          actorRoleLabel: ctx.staff.primaryRoleName,
          targetType: 'role',
          targetId: existing.id,
          targetLabel: existing.name,
          description: `Deleted unused custom role "${existing.name}".`,
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
    });
  }
}
