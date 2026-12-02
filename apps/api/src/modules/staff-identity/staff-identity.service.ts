import { randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type RoleKind } from '@prisma/client';
import type { Request, Response } from 'express';
import {
  evaluateRoleDelegation,
  evaluateStaffHierarchyGuard,
  normalizeEmailAddress,
  normalizePermissionsWithDependencies,
  normalizeTanzaniaPhone,
  sanitizePlainText,
  type GranularPermission,
  type RoleType,
} from '@jerseytz/domain';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import { SECURITY_CONFIG_KEY, type SecurityRuntimeConfig } from '../../config/security.config.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { SecurityAuditService } from '../security-audit/security-audit.service.js';
import { CookieCsrfService } from '../sessions/cookie-csrf.service.js';
import { IdentityCryptoService } from '../sessions/crypto.service.js';
import {
  type ResolvedAuthenticatedStaff,
  StaffSessionService,
} from '../sessions/staff-session.service.js';
import { IdentityNotificationService } from '../verification/notification.service.js';
import type {
  AssignStaffRolesDto,
  CreateStaffInvitationDto,
  ResetStaffMfaDto,
  StaffListQueryDto,
  UpdateOwnStaffProfileDto,
  UpdateSecurityPolicyDto,
  UpdateStaffMemberDto,
} from './staff-identity.dto.js';

function mapKind(kind: RoleKind): RoleType {
  if (kind === 'system_owner') return 'system-owner';
  if (kind === 'default_template') return 'default-template';
  return 'custom';
}

const INVITE_RESEND_COOLDOWN_MS = 60_000;

@Injectable()
export class StaffIdentityService {
  private readonly adminUrl: string;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) private readonly configService: ConfigService,
    @Inject(IdentityCryptoService) private readonly crypto: IdentityCryptoService,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(StaffSessionService) private readonly staffSessions: StaffSessionService,
    @Inject(IdentityNotificationService)
    private readonly notifications: IdentityNotificationService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {
    const sec = this.configService.getOrThrow<SecurityRuntimeConfig>(SECURITY_CONFIG_KEY);
    this.adminUrl = sec.adminUrl;
  }

  private async lockAndAssertNotLastActiveOwner(
    tx: Prisma.TransactionClient,
    targetStaffId: string,
    actionDescription: string,
  ): Promise<void> {
    // Row-level FOR UPDATE lock across all active owners prevents concurrent demotion/suspension races!
    const lockedOwners = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "staff_members"
      WHERE "is_owner" = true AND "status" = 'active'
      FOR UPDATE
    `;

    const isTargetAmongActiveOwners = lockedOwners.some(row => row.id === targetStaffId);
    if (isTargetAmongActiveOwners && lockedOwners.length <= 1) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'LAST_ACTIVE_OWNER_PROTECTED',
        message: `Cannot ${actionDescription} the last active Store Owner.`,
      });
    }
  }

  private projectStaffRecord(row: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    normalizedEmail: string;
    normalizedPhone: string | null;
    jobTitle: string;
    department: string;
    status: string;
    isOwner: boolean;
    mfaEnrolled: boolean;
    mfaEnrolledAt: Date | null;
    locationScopeMode: string;
    primaryLocationCode: string;
    preferences: Prisma.JsonValue;
    mutedNotificationEvents: string[];
    lastLoginAt: Date | null;
    lastActiveAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    roleAssignments: Array<{
      roleId: string;
      isPrimary: boolean;
      role: {
        id: string;
        name: string;
        kind: RoleKind;
        isArchived: boolean;
        permissions: Array<{ permissionId: string }>;
      };
    }>;
    locationScopes: Array<{ locationCode: string }>;
  }) {
    const activeRoles = row.roleAssignments.filter(ra => !ra.role.isArchived);
    const primary = activeRoles.find(ra => ra.isPrimary) ?? activeRoles[0];
    const additionalRoleIds = activeRoles
      .filter(ra => ra.roleId !== primary?.roleId)
      .map(ra => ra.roleId);
    const rawPerms = activeRoles.flatMap(ra =>
      ra.role.permissions.map(p => p.permissionId as GranularPermission),
    );
    const effectivePermissions =
      row.status === 'active' ? normalizePermissionsWithDependencies(rawPerms) : [];

    return {
      id: row.id,
      firstName: row.firstName,
      lastName: row.lastName,
      fullName: `${row.firstName} ${row.lastName}`.trim(),
      email: row.email,
      normalizedEmail: row.normalizedEmail,
      phone: row.normalizedPhone ?? '',
      jobTitle: row.jobTitle,
      department: row.department,
      roleId: primary?.roleId ?? 'role-sales-rep',
      roleName: primary?.role.name ?? 'Unassigned',
      additionalRoleIds,
      locationAccessMode: row.locationScopeMode === 'all' ? 'all' : 'selected',
      locationScopeMode: row.locationScopeMode,
      assignedLocationIds: row.locationScopes.map(ls => ls.locationCode),
      primaryLocationId: row.primaryLocationCode,
      status: row.status === 'disabled' ? 'archived' : row.status,
      rawStatus: row.status,
      isOwner: row.isOwner,
      mfaEnrolled: row.mfaEnrolled,
      mfaEnrolledAt: row.mfaEnrolledAt?.toISOString() ?? null,
      effectivePermissions,
      preferences: row.preferences,
      mutedNotificationEvents: row.mutedNotificationEvents,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
      lastActiveAt: row.lastActiveAt?.toISOString() ?? null,
    };
  }

  async listStaff(query: StaffListQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 50));
    const skip = (page - 1) * limit;

    const where: Prisma.StaffMemberRecordWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.department) where.department = query.department;
    if (query.roleId) {
      where.roleAssignments = { some: { roleId: query.roleId } };
    }
    if (query.locationCode) {
      where.OR = [
        { locationScopeMode: 'all' },
        { primaryLocationCode: query.locationCode },
        { locationScopes: { some: { locationCode: query.locationCode } } },
      ];
    }
    if (query.search?.trim()) {
      const q = query.search.trim();
      where.AND = [
        {
          OR: [
            { firstName: { contains: q, mode: 'insensitive' } },
            { lastName: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
            { jobTitle: { contains: q, mode: 'insensitive' } },
            { department: { contains: q, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.staffMemberRecord.findMany({
        where,
        include: {
          roleAssignments: {
            include: { role: { include: { permissions: true } } },
          },
          locationScopes: true,
        },
        orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.staffMemberRecord.count({ where }),
    ]);

    return {
      items: rows.map(r => this.projectStaffRecord(r)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getStaffById(id: string) {
    const row = await this.prisma.staffMemberRecord.findUnique({
      where: { id },
      include: {
        roleAssignments: {
          include: { role: { include: { permissions: true } } },
        },
        locationScopes: true,
      },
    });
    if (!row) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'STAFF_NOT_FOUND',
        message: 'Staff member not found.',
      });
    }

    const [sessions, recentAudit] = await Promise.all([
      this.staffSessions.listStaffSessions(row.id),
      this.prisma.securityAuditEvent.findMany({
        where: {
          OR: [{ actorStaffId: row.id }, { targetId: row.id }],
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);

    return {
      staff: this.projectStaffRecord(row),
      sessions,
      recentAudit: recentAudit.map(ev => ({
        id: ev.id,
        reference: ev.reference,
        eventType: ev.eventType,
        description: ev.description,
        outcome: ev.outcome,
        createdAt: ev.createdAt.toISOString(),
      })),
    };
  }

  private async validateTargetRoleDelegation(
    ctx: ResolvedAuthenticatedStaff,
    roleId: string,
    req: Request & RequestWithCorrelation,
  ) {
    const role = await this.prisma.role.findUnique({
      where: { id: roleId },
      include: { permissions: true },
    });
    if (!role || role.isArchived) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'ROLE_NOT_FOUND',
        message: `Role "${roleId}" does not exist or is archived.`,
      });
    }

    const check = evaluateRoleDelegation(
      { isOwner: ctx.staff.isOwner, permissions: ctx.staff.permissionsSet },
      {
        type: mapKind(role.kind),
        protected: role.isProtected,
        permissions: role.permissions.map(p => p.permissionId as GranularPermission),
      },
    );
    if (!check.allowed) {
      await this.audit.record({
        eventType: 'staff.role_delegation.denied',
        category: 'security',
        actorType: 'staff',
        actorStaffId: ctx.staff.id,
        actorLabel: ctx.staff.fullName,
        actorRoleLabel: ctx.staff.primaryRoleName,
        targetType: 'role',
        targetId: role.id,
        targetLabel: role.name,
        description: 'Blocked privilege escalation during staff role assignment/invitation.',
        outcome: 'denied',
        reason: check.reason,
        requestId: req.correlationId ?? null,
        ipAddress: req.ip ?? null,
      });
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'PRIVILEGE_ESCALATION_DENIED',
        message: check.reason,
      });
    }

    return role;
  }

  async listInvitations() {
    const rows = await this.prisma.staffInvitationRecord.findMany({
      include: {
        role: true,
        invitedBy: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const nowMs = Date.now();
    return {
      items: rows.map(inv => {
        const effectiveStatus =
          inv.status === 'pending' && inv.expiresAt.getTime() <= nowMs ? 'expired' : inv.status;
        return {
          id: inv.id,
          reference: inv.reference,
          firstName: inv.firstName,
          lastName: inv.lastName,
          email: inv.email,
          normalizedEmail: inv.normalizedEmail,
          phone: inv.normalizedPhone ?? '',
          jobTitle: inv.jobTitle,
          department: inv.department,
          roleId: inv.roleId,
          roleName: inv.role.name,
          locationAccessMode: inv.locationScopeMode === 'all' ? 'all' : 'selected',
          assignedLocationIds: inv.assignedLocationCodes,
          primaryLocationId: inv.primaryLocationCode,
          message: inv.message,
          status: effectiveStatus,
          deliveryStatus: inv.deliveryStatus,
          createdAt: inv.createdAt.toISOString(),
          expiresAt: inv.expiresAt.toISOString(),
          updatedAt: inv.updatedAt.toISOString(),
          invitedByStaffId: inv.invitedByStaffId,
          invitedByName: inv.invitedBy
            ? `${inv.invitedBy.firstName} ${inv.invitedBy.lastName}`.trim()
            : 'System',
        };
      }),
    };
  }

  async createInvitation(
    ctx: ResolvedAuthenticatedStaff,
    dto: CreateStaffInvitationDto,
    req: Request & RequestWithCorrelation,
  ) {
    const normalizedEmail = normalizeEmailAddress(dto.email);
    if (!normalizedEmail) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid employee email address.',
      });
    }

    const firstName = sanitizePlainText(dto.firstName, 80);
    const lastName = sanitizePlainText(dto.lastName, 80);
    const normalizedPhone = dto.phone?.trim() ? normalizeTanzaniaPhone(dto.phone) : undefined;
    if (dto.phone?.trim() && !normalizedPhone) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid Tanzanian telephone number.',
      });
    }

    const role = await this.validateTargetRoleDelegation(ctx, dto.roleId, req);

    const existingStaff = await this.prisma.staffMemberRecord.findUnique({
      where: { normalizedEmail },
    });
    if (existingStaff && existingStaff.status !== 'invited') {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'STAFF_EMAIL_EXISTS',
        message: 'An administrative staff account already exists for this email address.',
      });
    }

    const existingPending = await this.prisma.staffInvitationRecord.findFirst({
      where: { normalizedEmail, status: 'pending' },
    });
    if (existingPending && existingPending.expiresAt.getTime() > Date.now()) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'PENDING_INVITATION_EXISTS',
        message: 'An active pending invitation already exists for this email address.',
      });
    }

    const policy = await this.staffSessions.readEffectiveSecurityPolicy();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + policy.invitationExpiryHours * 3_600_000);
    const resendAvailableAt = new Date(now.getTime() + INVITE_RESEND_COOLDOWN_MS);
    const { rawToken, tokenDigest } = this.crypto.generateOpaqueToken(32);
    const reference = `INV-${now.getUTCFullYear()}-${randomBytes(3).toString('hex').toUpperCase()}`;

    const locationScopeMode =
      role.kind === 'system_owner' ? 'all' : (dto.locationAccessMode ?? role.defaultLocationScope);
    const primaryLocationCode = dto.primaryLocationId?.trim() || 'dev-main';
    const assignedLocationCodes =
      locationScopeMode === 'all'
        ? []
        : [
            ...new Set(
              (dto.assignedLocationIds ?? [primaryLocationCode]).map(s => s.trim()).filter(Boolean),
            ),
          ];

    const acceptUrl = `${this.adminUrl}/admin/accept-invite?token=${encodeURIComponent(rawToken)}`;

    let deliveryStatus = 'provider_unconfigured';
    try {
      const delivery = await this.notifications.sendEmailMessage({
        to: normalizedEmail,
        template: 'staff_invitation',
        subject: `You have been invited to JerseyTZ Admin (${role.name})`,
        textBody:
          `Hello ${firstName},\n\n` +
          `${ctx.staff.fullName} invited you to join JerseyTZ Admin as "${role.name}".\n` +
          `Accept your invitation within ${policy.invitationExpiryHours} hours:\n${acceptUrl}\n`,
        token: rawToken,
        actionUrl: acceptUrl,
        requestId: req.correlationId,
        requireConfiguredInProd: false,
      });
      deliveryStatus = delivery.status;
    } catch {
      deliveryStatus = 'provider_unconfigured';
    }

    const invitation = await this.prisma.executeTransaction(async tx => {
      if (existingPending) {
        await tx.staffInvitationRecord.update({
          where: { id: existingPending.id },
          data: { status: 'expired' },
        });
      }

      const created = await tx.staffInvitationRecord.create({
        data: {
          reference,
          firstName,
          lastName,
          email: normalizedEmail,
          normalizedEmail,
          normalizedPhone: normalizedPhone ?? null,
          jobTitle: sanitizePlainText(dto.jobTitle ?? '', 120),
          department: sanitizePlainText(dto.department ?? 'Operations', 80) || 'Operations',
          roleId: role.id,
          locationScopeMode,
          assignedLocationCodes,
          primaryLocationCode,
          message: sanitizePlainText(dto.message ?? '', 500),
          tokenDigest,
          status: 'pending',
          deliveryStatus,
          resendAvailableAt,
          expiresAt,
          invitedByStaffId: ctx.staff.id,
        },
        include: { role: true },
      });

      await this.audit.record(
        {
          eventType: 'staff.invitation.created',
          category: 'staff',
          actorType: 'staff',
          actorStaffId: ctx.staff.id,
          actorLabel: ctx.staff.fullName,
          actorRoleLabel: ctx.staff.primaryRoleName,
          targetType: 'staff_invitation',
          targetId: created.id,
          targetLabel: `${created.reference} (${created.email})`,
          description: `Invited ${created.email} to role "${role.name}".`,
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: req.ip ?? null,
          metadata: { roleId: role.id, locationScopeMode, deliveryStatus },
        },
        tx,
      );

      return created;
    });

    return {
      id: invitation.id,
      reference: invitation.reference,
      email: invitation.email,
      roleId: invitation.roleId,
      roleName: invitation.role.name,
      status: invitation.status,
      deliveryStatus: invitation.deliveryStatus,
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }

  async resendInvitation(
    ctx: ResolvedAuthenticatedStaff,
    invitationId: string,
    req: Request & RequestWithCorrelation,
  ) {
    const existing = await this.prisma.staffInvitationRecord.findUnique({
      where: { id: invitationId },
      include: { role: true },
    });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'INVITATION_NOT_FOUND',
        message: 'Invitation not found.',
      });
    }
    if (existing.status === 'accepted' || existing.status === 'revoked') {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'INVITATION_NOT_RESENDABLE',
        message: `Cannot resend an invitation with status "${existing.status}".`,
      });
    }
    if (existing.resendAvailableAt.getTime() > Date.now()) {
      throw new ApplicationException({
        status: HttpStatus.TOO_MANY_REQUESTS,
        code: 'RESEND_COOLDOWN_ACTIVE',
        message: 'Please wait before resending this invitation.',
      });
    }

    await this.validateTargetRoleDelegation(ctx, existing.roleId, req);

    const policy = await this.staffSessions.readEffectiveSecurityPolicy();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + policy.invitationExpiryHours * 3_600_000);
    const resendAvailableAt = new Date(now.getTime() + INVITE_RESEND_COOLDOWN_MS);
    const { rawToken, tokenDigest } = this.crypto.generateOpaqueToken(32);
    const acceptUrl = `${this.adminUrl}/admin/accept-invite?token=${encodeURIComponent(rawToken)}`;

    const delivery = await this.notifications.sendEmailMessage({
      to: existing.normalizedEmail,
      template: 'staff_invitation',
      subject: `Reminder: Your JerseyTZ Admin Invitation (${existing.role.name})`,
      textBody: `Accept your renewed JerseyTZ Admin invitation:\n${acceptUrl}\n`,
      token: rawToken,
      actionUrl: acceptUrl,
      requestId: req.correlationId,
      requireConfiguredInProd: false,
    });

    const updated = await this.prisma.staffInvitationRecord.update({
      where: { id: existing.id },
      data: {
        tokenDigest,
        status: 'pending',
        deliveryStatus: delivery.status,
        expiresAt,
        resendAvailableAt,
      },
    });

    await this.audit.record({
      eventType: 'staff.invitation.resent',
      category: 'staff',
      actorType: 'staff',
      actorStaffId: ctx.staff.id,
      actorLabel: ctx.staff.fullName,
      actorRoleLabel: ctx.staff.primaryRoleName,
      targetType: 'staff_invitation',
      targetId: updated.id,
      targetLabel: updated.reference,
      description: `Rotated token and renewed staff invitation ${updated.reference}.`,
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
    });

    return {
      id: updated.id,
      reference: updated.reference,
      status: updated.status,
      deliveryStatus: updated.deliveryStatus,
      expiresAt: updated.expiresAt.toISOString(),
    };
  }

  async revokeInvitation(
    ctx: ResolvedAuthenticatedStaff,
    invitationId: string,
    reason: string | undefined,
    req: Request & RequestWithCorrelation,
  ) {
    const existing = await this.prisma.staffInvitationRecord.findUnique({
      where: { id: invitationId },
    });
    if (!existing) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'INVITATION_NOT_FOUND',
        message: 'Invitation not found.',
      });
    }
    if (existing.status !== 'pending') {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'INVITATION_NOT_PENDING',
        message: `Invitation is already "${existing.status}".`,
      });
    }

    const updated = await this.prisma.staffInvitationRecord.update({
      where: { id: existing.id },
      data: {
        status: 'revoked',
        revokedAt: new Date(),
        revocationReason: sanitizePlainText(reason ?? 'Revoked by administrator', 200),
      },
    });

    await this.audit.record({
      eventType: 'staff.invitation.revoked',
      category: 'staff',
      actorType: 'staff',
      actorStaffId: ctx.staff.id,
      actorLabel: ctx.staff.fullName,
      actorRoleLabel: ctx.staff.primaryRoleName,
      targetType: 'staff_invitation',
      targetId: updated.id,
      targetLabel: updated.reference,
      description: `Revoked pending staff invitation ${updated.reference}.`,
      outcome: 'success',
      reason: updated.revocationReason ?? '',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
    });

    return {
      id: updated.id,
      reference: updated.reference,
      status: updated.status,
    };
  }

  async updateStaffMember(
    ctx: ResolvedAuthenticatedStaff,
    targetStaffId: string,
    dto: UpdateStaffMemberDto,
    req: Request & RequestWithCorrelation,
  ) {
    const target = await this.prisma.staffMemberRecord.findUnique({
      where: { id: targetStaffId },
    });
    if (!target) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'STAFF_NOT_FOUND',
        message: 'Staff member not found.',
      });
    }

    const isSelf = ctx.staff.id === target.id;
    if (
      isSelf &&
      (dto.roleId !== undefined ||
        dto.locationAccessMode !== undefined ||
        dto.assignedLocationIds !== undefined)
    ) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'SELF_ELEVATION_FORBIDDEN',
        message: 'Staff members cannot modify their own roles or location scopes.',
      });
    }

    if (!isSelf) {
      const hierarchy = evaluateStaffHierarchyGuard(
        { id: ctx.staff.id, isOwner: ctx.staff.isOwner },
        { id: target.id, isOwner: target.isOwner },
        'update-roles',
      );
      if (!hierarchy.allowed) {
        throw new ApplicationException({
          status: HttpStatus.FORBIDDEN,
          code: 'HIERARCHY_VIOLATION',
          message: hierarchy.reason,
        });
      }
    }

    const nextRole = dto.roleId
      ? await this.validateTargetRoleDelegation(ctx, dto.roleId, req)
      : undefined;

    const normalizedEmail =
      dto.email !== undefined ? normalizeEmailAddress(dto.email) : target.normalizedEmail;
    if (!normalizedEmail) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid email address.',
      });
    }

    const normalizedPhone =
      dto.phone !== undefined
        ? dto.phone.trim()
          ? normalizeTanzaniaPhone(dto.phone)
          : null
        : target.normalizedPhone;
    if (dto.phone?.trim() && !normalizedPhone) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid Tanzanian telephone number.',
      });
    }

    const updated = await this.prisma.executeTransaction(
      async tx => {
        const nextIsOwner = nextRole ? nextRole.kind === 'system_owner' : target.isOwner;
        if (target.isOwner && !nextIsOwner) {
          await this.lockAndAssertNotLastActiveOwner(tx, target.id, 'demote');
        }

        if (nextRole) {
          await tx.staffRoleAssignment.deleteMany({ where: { staffId: target.id } });
          await tx.staffRoleAssignment.create({
            data: {
              staffId: target.id,
              roleId: nextRole.id,
              isPrimary: true,
              assignedByStaffId: ctx.staff.id,
            },
          });
        }

        if (dto.assignedLocationIds !== undefined || dto.locationAccessMode !== undefined) {
          await tx.staffLocationScope.deleteMany({ where: { staffId: target.id } });
          const primaryCode = dto.primaryLocationId?.trim() || target.primaryLocationCode;
          const codes = [
            ...new Set((dto.assignedLocationIds ?? []).map(c => c.trim()).filter(Boolean)),
          ];
          if (codes.length > 0) {
            await tx.staffLocationScope.createMany({
              data: codes.map(code => ({
                staffId: target.id,
                locationCode: code,
                isPrimary: code === primaryCode,
              })),
            });
          }
        }

        const saved = await tx.staffMemberRecord.update({
          where: { id: target.id },
          data: {
            ...(dto.firstName !== undefined
              ? { firstName: sanitizePlainText(dto.firstName, 80) }
              : {}),
            ...(dto.lastName !== undefined
              ? { lastName: sanitizePlainText(dto.lastName, 80) }
              : {}),
            email: normalizedEmail,
            normalizedEmail,
            normalizedPhone,
            ...(dto.jobTitle !== undefined
              ? { jobTitle: sanitizePlainText(dto.jobTitle, 120) }
              : {}),
            ...(dto.department !== undefined
              ? { department: sanitizePlainText(dto.department, 80) }
              : {}),
            isOwner: nextIsOwner,
            ...(dto.locationAccessMode !== undefined
              ? { locationScopeMode: nextIsOwner ? 'all' : dto.locationAccessMode }
              : {}),
            ...(dto.primaryLocationId !== undefined
              ? { primaryLocationCode: dto.primaryLocationId.trim() || 'dev-main' }
              : {}),
          },
          include: {
            roleAssignments: { include: { role: { include: { permissions: true } } } },
            locationScopes: true,
          },
        });

        await this.audit.record(
          {
            eventType: 'staff.updated',
            category: 'staff',
            actorType: 'staff',
            actorStaffId: ctx.staff.id,
            actorLabel: ctx.staff.fullName,
            actorRoleLabel: ctx.staff.primaryRoleName,
            targetType: 'staff',
            targetId: saved.id,
            targetLabel: `${saved.firstName} ${saved.lastName}`.trim(),
            description: `Updated staff profile/access for ${saved.email}.`,
            outcome: 'success',
            requestId: req.correlationId ?? null,
            ipAddress: req.ip ?? null,
          },
          tx,
        );

        return saved;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return this.projectStaffRecord(updated);
  }

  async assignStaffRoles(
    ctx: ResolvedAuthenticatedStaff,
    targetStaffId: string,
    dto: AssignStaffRolesDto,
    req: Request & RequestWithCorrelation,
  ) {
    const target = await this.prisma.staffMemberRecord.findUnique({
      where: { id: targetStaffId },
    });
    if (!target) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'STAFF_NOT_FOUND',
        message: 'Staff member not found.',
      });
    }

    const hierarchy = evaluateStaffHierarchyGuard(
      { id: ctx.staff.id, isOwner: ctx.staff.isOwner },
      { id: target.id, isOwner: target.isOwner },
      'update-roles',
    );
    if (!hierarchy.allowed) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'SELF_ELEVATION_FORBIDDEN',
        message: hierarchy.reason,
      });
    }

    const allRoleIds = [
      dto.primaryRoleId,
      ...(dto.additionalRoleIds ?? []).filter(id => id !== dto.primaryRoleId),
    ];

    const validatedRoles = [];
    for (const rId of allRoleIds) {
      validatedRoles.push(await this.validateTargetRoleDelegation(ctx, rId, req));
    }

    const nextIsOwner = validatedRoles.some(r => r.kind === 'system_owner');

    const updated = await this.prisma.executeTransaction(
      async tx => {
        if (target.isOwner && !nextIsOwner) {
          await this.lockAndAssertNotLastActiveOwner(tx, target.id, 'remove Store Owner role from');
        }

        await tx.staffRoleAssignment.deleteMany({ where: { staffId: target.id } });
        await tx.staffRoleAssignment.createMany({
          data: allRoleIds.map(rId => ({
            staffId: target.id,
            roleId: rId,
            isPrimary: rId === dto.primaryRoleId,
            assignedByStaffId: ctx.staff.id,
          })),
        });

        if (dto.assignedLocationIds !== undefined) {
          await tx.staffLocationScope.deleteMany({ where: { staffId: target.id } });
          const primaryCode = dto.primaryLocationId?.trim() || target.primaryLocationCode;
          const codes = [...new Set(dto.assignedLocationIds.map(s => s.trim()).filter(Boolean))];
          if (codes.length > 0) {
            await tx.staffLocationScope.createMany({
              data: codes.map(code => ({
                staffId: target.id,
                locationCode: code,
                isPrimary: code === primaryCode,
              })),
            });
          }
        }

        const saved = await tx.staffMemberRecord.update({
          where: { id: target.id },
          data: {
            isOwner: nextIsOwner,
            ...(dto.locationAccessMode !== undefined
              ? { locationScopeMode: nextIsOwner ? 'all' : dto.locationAccessMode }
              : {}),
            ...(dto.primaryLocationId !== undefined
              ? { primaryLocationCode: dto.primaryLocationId.trim() || 'dev-main' }
              : {}),
          },
          include: {
            roleAssignments: { include: { role: { include: { permissions: true } } } },
            locationScopes: true,
          },
        });

        await this.audit.record(
          {
            eventType: 'staff.roles.assigned',
            category: 'staff',
            actorType: 'staff',
            actorStaffId: ctx.staff.id,
            actorLabel: ctx.staff.fullName,
            actorRoleLabel: ctx.staff.primaryRoleName,
            targetType: 'staff',
            targetId: saved.id,
            targetLabel: saved.email,
            description: `Assigned role(s) [${allRoleIds.join(', ')}] to ${saved.email}.`,
            outcome: 'success',
            requestId: req.correlationId ?? null,
            ipAddress: req.ip ?? null,
            metadata: { roleIds: allRoleIds },
          },
          tx,
        );

        return saved;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return this.projectStaffRecord(updated);
  }

  async changeStaffStatus(
    ctx: ResolvedAuthenticatedStaff,
    targetStaffId: string,
    nextStatus: 'active' | 'suspended' | 'disabled',
    reason: string | undefined,
    req: Request & RequestWithCorrelation,
  ) {
    const target = await this.prisma.staffMemberRecord.findUnique({
      where: { id: targetStaffId },
    });
    if (!target) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'STAFF_NOT_FOUND',
        message: 'Staff member not found.',
      });
    }

    const hierarchyAction = nextStatus === 'disabled' ? 'disable' : 'suspend';
    const hierarchy = evaluateStaffHierarchyGuard(
      { id: ctx.staff.id, isOwner: ctx.staff.isOwner },
      { id: target.id, isOwner: target.isOwner },
      hierarchyAction,
    );
    if (!hierarchy.allowed) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'HIERARCHY_VIOLATION',
        message: hierarchy.reason,
      });
    }

    const updated = await this.prisma.executeTransaction(
      async tx => {
        if (nextStatus !== 'active' && target.isOwner) {
          await this.lockAndAssertNotLastActiveOwner(tx, target.id, nextStatus);
        }

        const saved = await tx.staffMemberRecord.update({
          where: { id: target.id },
          data: { status: nextStatus },
          include: {
            roleAssignments: { include: { role: { include: { permissions: true } } } },
            locationScopes: true,
          },
        });

        let revokedCount = 0;
        if (nextStatus !== 'active') {
          revokedCount = await this.staffSessions.revokeAllStaffSessions(
            target.id,
            `staff_${nextStatus}`,
            undefined,
            tx,
          );
        }

        await this.audit.record(
          {
            eventType: `staff.status.${nextStatus}`,
            category: 'security',
            actorType: 'staff',
            actorStaffId: ctx.staff.id,
            actorLabel: ctx.staff.fullName,
            actorRoleLabel: ctx.staff.primaryRoleName,
            targetType: 'staff',
            targetId: saved.id,
            targetLabel: saved.email,
            description: `Changed staff status to "${nextStatus}" (revoked ${revokedCount} session(s)).`,
            outcome: 'success',
            reason: sanitizePlainText(reason ?? '', 200),
            requestId: req.correlationId ?? null,
            ipAddress: req.ip ?? null,
            metadata: { previousStatus: target.status, nextStatus, revokedCount },
          },
          tx,
        );

        return saved;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return this.projectStaffRecord(updated);
  }

  async revokeStaffSession(
    ctx: ResolvedAuthenticatedStaff,
    targetStaffId: string,
    sessionId: string,
    req: Request & RequestWithCorrelation,
    res: Response,
  ): Promise<void> {
    const target = await this.prisma.staffMemberRecord.findUnique({
      where: { id: targetStaffId },
    });
    if (!target) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'STAFF_NOT_FOUND',
        message: 'Staff member not found.',
      });
    }

    const hierarchy = evaluateStaffHierarchyGuard(
      { id: ctx.staff.id, isOwner: ctx.staff.isOwner },
      { id: target.id, isOwner: target.isOwner },
      'revoke-sessions',
    );
    if (!hierarchy.allowed) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'HIERARCHY_VIOLATION',
        message: hierarchy.reason,
      });
    }

    const count = await this.staffSessions.revokeSessionById(sessionId, 'admin_revoked', target.id);
    if (count === 0) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'SESSION_NOT_FOUND',
        message: 'Active session not found for this staff member.',
      });
    }

    if (sessionId === ctx.session.id) {
      this.cookies.clearStaffSessionCookies(res);
    }

    await this.audit.record({
      eventType: 'staff.session.revoked',
      category: 'security',
      actorType: 'staff',
      actorStaffId: ctx.staff.id,
      actorLabel: ctx.staff.fullName,
      actorRoleLabel: ctx.staff.primaryRoleName,
      targetType: 'staff_session',
      targetId: sessionId,
      targetLabel: target.email,
      description: `Revoked session ${sessionId} for ${target.email}.`,
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
    });
  }

  async revokeAllTargetSessions(
    ctx: ResolvedAuthenticatedStaff,
    targetStaffId: string,
    req: Request & RequestWithCorrelation,
    res: Response,
  ): Promise<{ revokedCount: number }> {
    const target = await this.prisma.staffMemberRecord.findUnique({
      where: { id: targetStaffId },
    });
    if (!target) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'STAFF_NOT_FOUND',
        message: 'Staff member not found.',
      });
    }

    const hierarchy = evaluateStaffHierarchyGuard(
      { id: ctx.staff.id, isOwner: ctx.staff.isOwner },
      { id: target.id, isOwner: target.isOwner },
      'revoke-sessions',
    );
    if (!hierarchy.allowed) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'HIERARCHY_VIOLATION',
        message: hierarchy.reason,
      });
    }

    const revokedCount = await this.staffSessions.revokeAllStaffSessions(
      target.id,
      'admin_revoked_all',
    );
    if (target.id === ctx.staff.id) {
      this.cookies.clearStaffSessionCookies(res);
    }

    await this.audit.record({
      eventType: 'staff.session.revoked_all',
      category: 'security',
      actorType: 'staff',
      actorStaffId: ctx.staff.id,
      actorLabel: ctx.staff.fullName,
      actorRoleLabel: ctx.staff.primaryRoleName,
      targetType: 'staff',
      targetId: target.id,
      targetLabel: target.email,
      description: `Revoked all (${revokedCount}) active sessions for ${target.email}.`,
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
    });

    return { revokedCount };
  }

  async resetStaffMfa(
    ctx: ResolvedAuthenticatedStaff,
    dto: ResetStaffMfaDto,
    req: Request & RequestWithCorrelation,
  ): Promise<void> {
    const target = await this.prisma.staffMemberRecord.findUnique({
      where: { id: dto.staffId },
    });
    if (!target) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'STAFF_NOT_FOUND',
        message: 'Target staff member not found.',
      });
    }

    const hierarchy = evaluateStaffHierarchyGuard(
      { id: ctx.staff.id, isOwner: ctx.staff.isOwner },
      { id: target.id, isOwner: target.isOwner },
      'reset-mfa',
    );
    if (!hierarchy.allowed) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'HIERARCHY_VIOLATION',
        message: hierarchy.reason,
      });
    }

    // Step-up verification of the acting administrator's own password
    const actorCred = await this.prisma.staffCredential.findUnique({
      where: { staffId: ctx.staff.id },
    });
    if (
      !actorCred ||
      !(await this.crypto.verifyPassword(actorCred.passwordHash, dto.currentPassword))
    ) {
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'INVALID_CREDENTIALS',
        message: 'Your administrative password is incorrect.',
      });
    }

    await this.prisma.executeTransaction(async tx => {
      await tx.staffMfaCredential.deleteMany({ where: { staffId: target.id } });
      await tx.staffRecoveryCode.deleteMany({ where: { staffId: target.id } });
      await tx.staffMemberRecord.update({
        where: { id: target.id },
        data: { mfaEnrolled: false, mfaEnrolledAt: null },
      });
      await this.staffSessions.revokeAllStaffSessions(
        target.id,
        'mfa_reset_by_admin',
        undefined,
        tx,
      );
      await this.audit.record(
        {
          eventType: 'staff.mfa.reset',
          category: 'security',
          actorType: 'staff',
          actorStaffId: ctx.staff.id,
          actorLabel: ctx.staff.fullName,
          actorRoleLabel: ctx.staff.primaryRoleName,
          targetType: 'staff',
          targetId: target.id,
          targetLabel: target.email,
          description: `Reset MFA credentials and revoked active sessions for ${target.email}.`,
          outcome: 'success',
          reason: sanitizePlainText(dto.reason ?? 'Controlled administrative MFA reset', 200),
          requestId: req.correlationId ?? null,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
    });
  }

  async updateSecurityPolicy(
    ctx: ResolvedAuthenticatedStaff,
    dto: UpdateSecurityPolicyDto,
    req: Request & RequestWithCorrelation,
  ) {
    const updated = await this.prisma.storeSecurityPolicy.upsert({
      where: { id: 'default' },
      update: dto,
      create: { id: 'default', ...dto },
    });

    await this.audit.record({
      eventType: 'security.policy.updated',
      category: 'security',
      actorType: 'staff',
      actorStaffId: ctx.staff.id,
      actorLabel: ctx.staff.fullName,
      actorRoleLabel: ctx.staff.primaryRoleName,
      targetType: 'security_policy',
      targetId: 'default',
      targetLabel: 'Store Security Policy',
      description: `Updated store security policy (mfaPolicy=${dto.mfaPolicy}, idle=${dto.idleTimeoutMinutes}m).`,
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
      metadata: { ...dto },
    });

    return updated;
  }

  async updateOwnProfile(
    ctx: ResolvedAuthenticatedStaff,
    dto: UpdateOwnStaffProfileDto,
    req: Request & RequestWithCorrelation,
  ) {
    const normalizedPhone = dto.phone?.trim() ? normalizeTanzaniaPhone(dto.phone) : null;
    if (dto.phone?.trim() && !normalizedPhone) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid Tanzanian telephone number.',
      });
    }

    const updated = await this.prisma.staffMemberRecord.update({
      where: { id: ctx.staff.id },
      data: {
        firstName: sanitizePlainText(dto.firstName, 80),
        lastName: sanitizePlainText(dto.lastName, 80),
        normalizedPhone,
        ...(dto.jobTitle !== undefined ? { jobTitle: sanitizePlainText(dto.jobTitle, 120) } : {}),
        ...(dto.preferences !== undefined
          ? { preferences: dto.preferences as Prisma.InputJsonValue }
          : {}),
        ...(dto.mutedNotificationEvents !== undefined
          ? { mutedNotificationEvents: dto.mutedNotificationEvents }
          : {}),
      },
      include: {
        roleAssignments: { include: { role: { include: { permissions: true } } } },
        locationScopes: true,
      },
    });

    await this.audit.record({
      eventType: 'staff.own_profile.updated',
      category: 'staff',
      actorType: 'staff',
      actorStaffId: ctx.staff.id,
      actorLabel: ctx.staff.fullName,
      actorRoleLabel: ctx.staff.primaryRoleName,
      targetType: 'staff',
      targetId: ctx.staff.id,
      targetLabel: ctx.staff.email,
      description: 'Updated personal administrative profile preferences.',
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
    });

    return this.projectStaffRecord(updated);
  }
}
