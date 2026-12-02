import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma, StaffSession } from '@prisma/client';
import type { Request } from 'express';
import {
  normalizePermissionsWithDependencies,
  type ExtendedLocationScopeMode,
  type GranularPermission,
} from '@jerseytz/domain';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import { SECURITY_CONFIG_KEY, type SecurityRuntimeConfig } from '../../config/security.config.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { COOKIE_NAMES, CookieCsrfService, describeUserAgentDevice } from './cookie-csrf.service.js';
import { IdentityCryptoService } from './crypto.service.js';

export interface ResolvedAuthenticatedStaff {
  session: StaffSession;
  staff: {
    id: string;
    firstName: string;
    lastName: string;
    fullName: string;
    email: string;
    normalizedEmail: string;
    phone: string | null;
    jobTitle: string;
    department: string;
    status: string;
    isOwner: boolean;
    mfaEnrolled: boolean;
    primaryRoleId: string;
    primaryRoleName: string;
    additionalRoleIds: string[];
    permissions: GranularPermission[];
    permissionsSet: ReadonlySet<GranularPermission>;
    locationScopeMode: ExtendedLocationScopeMode;
    assignedLocationCodes: string[];
    primaryLocationCode: string;
  };
}

export interface ResolvedPreauthStaff {
  session: StaffSession;
  staffId: string;
  email: string;
  fullName: string;
  mfaEnrolled: boolean;
  preauthPurpose: 'mfa_enroll' | 'mfa_challenge';
}

const PREAUTH_DURATION_MINUTES = 10;
const ACTIVITY_SLIDE_THRESHOLD_MS = 30_000;

@Injectable()
export class StaffSessionService {
  private readonly defaultIdleMinutes: number;
  private readonly defaultAbsoluteHours: number;
  private readonly defaultMfaPolicy: 'all-staff' | 'owners-and-admins' | 'optional';

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(IdentityCryptoService) private readonly crypto: IdentityCryptoService,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(ConfigService) private readonly configService: ConfigService,
  ) {
    const security = this.configService.getOrThrow<SecurityRuntimeConfig>(SECURITY_CONFIG_KEY);
    this.defaultIdleMinutes = security.staffSessionIdleMinutes;
    this.defaultAbsoluteHours = security.staffSessionAbsoluteHours;
    this.defaultMfaPolicy = security.staffMfaPolicy;
  }

  async readEffectiveSecurityPolicy(tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    const stored = await db.storeSecurityPolicy.findUnique({ where: { id: 'default' } });
    return {
      sessionDurationHours: stored?.sessionDurationHours ?? this.defaultAbsoluteHours,
      idleTimeoutMinutes: stored?.idleTimeoutMinutes ?? this.defaultIdleMinutes,
      passwordMinLength: stored?.passwordMinLength ?? 15,
      mfaPolicy: (stored?.mfaPolicy ?? this.defaultMfaPolicy) as
        'all-staff' | 'owners-and-admins' | 'optional',
      maxLoginAttempts: stored?.maxLoginAttempts ?? 5,
      lockoutMinutes: stored?.lockoutMinutes ?? 15,
      invitationExpiryHours: stored?.invitationExpiryHours ?? 72,
      requireReauthForSensitiveActions: stored?.requireReauthForSensitiveActions ?? true,
    };
  }

  isMfaRequiredForStaff(
    policy: 'all-staff' | 'owners-and-admins' | 'optional',
    params: { isOwner: boolean; roleIds: readonly string[]; mfaEnrolled: boolean },
  ): boolean {
    if (params.mfaEnrolled) return true; // Once enrolled, MFA is ALWAYS enforced at login
    if (params.isOwner) return true; // Store Owners ALWAYS require MFA
    if (policy === 'all-staff') return true;
    if (policy === 'owners-and-admins') {
      return (
        params.roleIds.includes('role-owner') ||
        params.roleIds.includes('role-admin') ||
        params.roleIds.includes('role-finance-officer')
      );
    }
    return false;
  }

  async createPreauthSession(
    staffId: string,
    purpose: 'mfa_enroll' | 'mfa_challenge',
    req: Request,
    tx?: Prisma.TransactionClient,
  ): Promise<{ session: StaffSession; rawToken: string; csrfToken: string }> {
    const db = tx ?? this.prisma;
    const { rawToken, tokenDigest } = this.crypto.generateOpaqueToken(32);
    const csrfToken = this.crypto.generateCsrfToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + PREAUTH_DURATION_MINUTES * 60_000);
    const userAgent = req.headers['user-agent']?.slice(0, 512) ?? null;
    const ipAddress = (req.ip || req.socket?.remoteAddress || null)?.slice(0, 64) ?? null;

    const session = await db.staffSession.create({
      data: {
        staffId,
        audience: 'staff_preauth',
        preauthPurpose: purpose,
        tokenDigest,
        csrfSecret: csrfToken,
        ipAddress,
        userAgent,
        deviceLabel: describeUserAgentDevice(userAgent ?? undefined),
        createdAt: now,
        lastActivityAt: now,
        lastAuthenticatedAt: now,
        idleExpiresAt: expiresAt,
        absoluteExpiresAt: expiresAt,
      },
    });

    return { session, rawToken, csrfToken };
  }

  async createFullSession(
    staffId: string,
    req: Request,
    options?: { mfaVerified?: boolean; revokePreauthSessionId?: string },
    tx?: Prisma.TransactionClient,
  ): Promise<{ session: StaffSession; rawToken: string; csrfToken: string }> {
    const run = async (db: Prisma.TransactionClient) => {
      if (options?.revokePreauthSessionId) {
        await db.staffSession.updateMany({
          where: { id: options.revokePreauthSessionId, staffId, revokedAt: null },
          data: { revokedAt: new Date(), revocationReason: 'upgraded_to_full_session' },
        });
      }
      const policy = await this.readEffectiveSecurityPolicy(db);
      const { rawToken, tokenDigest } = this.crypto.generateOpaqueToken(32);
      const csrfToken = this.crypto.generateCsrfToken();
      const now = new Date();
      const absoluteExpiresAt = new Date(now.getTime() + policy.sessionDurationHours * 3_600_000);
      const idleCandidate = new Date(now.getTime() + policy.idleTimeoutMinutes * 60_000);
      const idleExpiresAt =
        idleCandidate.getTime() < absoluteExpiresAt.getTime() ? idleCandidate : absoluteExpiresAt;

      const userAgent = req.headers['user-agent']?.slice(0, 512) ?? null;
      const ipAddress = (req.ip || req.socket?.remoteAddress || null)?.slice(0, 64) ?? null;

      await db.staffMemberRecord.update({
        where: { id: staffId },
        data: { lastLoginAt: now, lastActiveAt: now },
      });

      const session = await db.staffSession.create({
        data: {
          staffId,
          audience: 'staff',
          preauthPurpose: null,
          tokenDigest,
          csrfSecret: csrfToken,
          mfaVerifiedAt: options?.mfaVerified ? now : null,
          lastAuthenticatedAt: now,
          ipAddress,
          userAgent,
          deviceLabel: describeUserAgentDevice(userAgent ?? undefined),
          createdAt: now,
          lastActivityAt: now,
          idleExpiresAt,
          absoluteExpiresAt,
        },
      });

      return { session, rawToken, csrfToken };
    };

    return tx ? run(tx) : this.prisma.executeTransaction(run);
  }

  async validatePreauthRequest(req: Request): Promise<ResolvedPreauthStaff | null> {
    const rawToken = this.cookies.readCookie(req, COOKIE_NAMES.staffPreauth);
    if (!rawToken) return null;

    const tokenDigest = this.crypto.sha256Hex(rawToken);
    const record = await this.prisma.staffSession.findUnique({
      where: { tokenDigest },
      include: { staff: true },
    });

    if (!record || record.audience !== 'staff_preauth') return null;

    const now = new Date();
    if (
      record.revokedAt !== null ||
      record.idleExpiresAt.getTime() <= now.getTime() ||
      record.absoluteExpiresAt.getTime() <= now.getTime()
    ) {
      return null;
    }

    if (record.staff.status !== 'active') {
      await this.revokeSessionById(record.id, `staff_${record.staff.status}`);
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'STAFF_ACCOUNT_INACTIVE',
        message: 'Administrative account is not active.',
      });
    }

    this.cookies.assertSessionCsrfValid(req, record.csrfSecret);

    return {
      session: record,
      staffId: record.staff.id,
      email: record.staff.email,
      fullName: `${record.staff.firstName} ${record.staff.lastName}`.trim(),
      mfaEnrolled: record.staff.mfaEnrolled,
      preauthPurpose: record.preauthPurpose === 'mfa_enroll' ? 'mfa_enroll' : 'mfa_challenge',
    };
  }

  async validateFullRequestSession(
    req: Request,
    options?: { enforceCsrfOnMutation?: boolean },
  ): Promise<ResolvedAuthenticatedStaff | null> {
    const rawToken = this.cookies.readCookie(req, COOKIE_NAMES.staffSession);
    if (!rawToken) {
      // Explicitly detect attempts to use a pre-MFA token against full administrative endpoints
      const preauthCookie = this.cookies.readCookie(req, COOKIE_NAMES.staffPreauth);
      if (preauthCookie) {
        throw new ApplicationException({
          status: HttpStatus.FORBIDDEN,
          code: 'MFA_VERIFICATION_REQUIRED',
          message:
            'Multi-factor authentication must be completed before accessing administrative resources.',
        });
      }
      return null;
    }

    const tokenDigest = this.crypto.sha256Hex(rawToken);
    const record = await this.prisma.staffSession.findUnique({
      where: { tokenDigest },
      include: {
        staff: {
          include: {
            roleAssignments: {
              include: {
                role: {
                  include: { permissions: true },
                },
              },
            },
            locationScopes: true,
          },
        },
      },
    });

    if (!record || record.audience !== 'staff') return null;

    const now = new Date();
    if (
      record.revokedAt !== null ||
      record.idleExpiresAt.getTime() <= now.getTime() ||
      record.absoluteExpiresAt.getTime() <= now.getTime()
    ) {
      return null;
    }

    if (record.staff.status !== 'active') {
      await this.revokeSessionById(record.id, `staff_${record.staff.status}`);
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'STAFF_ACCOUNT_INACTIVE',
        message: 'This administrative account has been suspended or disabled.',
      });
    }

    const policy = await this.readEffectiveSecurityPolicy();
    const roleIds = record.staff.roleAssignments
      .filter(ra => !ra.role.isArchived)
      .map(ra => ra.roleId);
    const isOwner =
      record.staff.isOwner ||
      record.staff.roleAssignments.some(
        ra => !ra.role.isArchived && ra.role.kind === 'system_owner',
      );

    if (
      this.isMfaRequiredForStaff(policy.mfaPolicy, {
        isOwner,
        roleIds,
        mfaEnrolled: record.staff.mfaEnrolled,
      }) &&
      (!record.staff.mfaEnrolled || !record.mfaVerifiedAt)
    ) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'MFA_ENROLLMENT_REQUIRED',
        message:
          'Multi-factor authentication enrollment and verification is required for your role.',
      });
    }

    if (options?.enforceCsrfOnMutation !== false) {
      this.cookies.assertSessionCsrfValid(req, record.csrfSecret);
    }

    // Resolve live effective permissions directly from DB roles (revoked permissions take effect immediately!)
    const rawGranted: GranularPermission[] = [];
    for (const assignment of record.staff.roleAssignments) {
      if (assignment.role.isArchived) continue;
      for (const rp of assignment.role.permissions) {
        rawGranted.push(rp.permissionId as GranularPermission);
      }
    }
    const permissions = normalizePermissionsWithDependencies(rawGranted);
    const permissionsSet = new Set<GranularPermission>(permissions);

    const primaryAssignment =
      record.staff.roleAssignments.find(ra => ra.isPrimary && !ra.role.isArchived) ??
      record.staff.roleAssignments.find(ra => !ra.role.isArchived);
    const additionalRoleIds = record.staff.roleAssignments
      .filter(ra => !ra.role.isArchived && ra.roleId !== primaryAssignment?.roleId)
      .map(ra => ra.roleId);

    const assignedLocationCodes = record.staff.locationScopes.map(ls => ls.locationCode);
    const effectiveLocationMode: ExtendedLocationScopeMode = isOwner
      ? 'all'
      : record.staff.locationScopeMode === 'all'
        ? 'all'
        : record.staff.locationScopeMode === 'none' || assignedLocationCodes.length === 0
          ? 'none'
          : 'selected';

    if (now.getTime() - record.lastActivityAt.getTime() >= ACTIVITY_SLIDE_THRESHOLD_MS) {
      const nextIdleCandidate = new Date(now.getTime() + policy.idleTimeoutMinutes * 60_000);
      const nextIdle =
        nextIdleCandidate.getTime() < record.absoluteExpiresAt.getTime()
          ? nextIdleCandidate
          : record.absoluteExpiresAt;
      await Promise.all([
        this.prisma.staffSession.updateMany({
          where: { id: record.id, revokedAt: null },
          data: { lastActivityAt: now, idleExpiresAt: nextIdle },
        }),
        this.prisma.staffMemberRecord.updateMany({
          where: { id: record.staff.id },
          data: { lastActiveAt: now },
        }),
      ]).catch(() => undefined);
    }

    return {
      session: record,
      staff: {
        id: record.staff.id,
        firstName: record.staff.firstName,
        lastName: record.staff.lastName,
        fullName: `${record.staff.firstName} ${record.staff.lastName}`.trim(),
        email: record.staff.email,
        normalizedEmail: record.staff.normalizedEmail,
        phone: record.staff.normalizedPhone,
        jobTitle: record.staff.jobTitle,
        department: record.staff.department,
        status: record.staff.status,
        isOwner,
        mfaEnrolled: record.staff.mfaEnrolled,
        primaryRoleId: primaryAssignment?.roleId ?? 'unassigned',
        primaryRoleName: primaryAssignment?.role.name ?? 'Unassigned',
        additionalRoleIds,
        permissions,
        permissionsSet,
        locationScopeMode: effectiveLocationMode,
        assignedLocationCodes,
        primaryLocationCode: record.staff.primaryLocationCode,
      },
    };
  }

  async revokeSessionById(
    sessionId: string,
    reason: string,
    staffIdScope?: string,
  ): Promise<number> {
    const res = await this.prisma.staffSession.updateMany({
      where: {
        id: sessionId,
        ...(staffIdScope ? { staffId: staffIdScope } : {}),
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revocationReason: reason,
      },
    });
    return res.count;
  }

  async revokeAllStaffSessions(
    staffId: string,
    reason: string,
    excludeSessionId?: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const db = tx ?? this.prisma;
    const res = await db.staffSession.updateMany({
      where: {
        staffId,
        revokedAt: null,
        ...(excludeSessionId ? { id: { not: excludeSessionId } } : {}),
      },
      data: {
        revokedAt: new Date(),
        revocationReason: reason,
      },
    });
    return res.count;
  }

  async listStaffSessions(staffId: string, currentSessionId?: string) {
    const now = new Date();
    const rows = await this.prisma.staffSession.findMany({
      where: {
        staffId,
        audience: 'staff',
        revokedAt: null,
        idleExpiresAt: { gt: now },
        absoluteExpiresAt: { gt: now },
      },
      orderBy: { lastActivityAt: 'desc' },
    });

    return rows.map(row => ({
      id: row.id,
      deviceLabel: row.deviceLabel,
      ipAddress: row.ipAddress,
      mfaVerified: Boolean(row.mfaVerifiedAt),
      createdAt: row.createdAt.toISOString(),
      lastActivityAt: row.lastActivityAt.toISOString(),
      expiresAt: (row.idleExpiresAt.getTime() < row.absoluteExpiresAt.getTime()
        ? row.idleExpiresAt
        : row.absoluteExpiresAt
      ).toISOString(),
      isCurrent: row.id === currentSessionId,
    }));
  }
}
