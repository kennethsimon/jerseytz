import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  normalizeEmailAddress,
  normalizeTanzaniaPhone,
  sanitizePlainText,
  validatePasswordStrength,
} from '@jerseytz/domain';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { SecurityAuditService } from '../security-audit/security-audit.service.js';
import { AUTH_RATE_RULES, AuthRateLimiterService } from '../sessions/auth-rate-limiter.service.js';
import { CookieCsrfService } from '../sessions/cookie-csrf.service.js';
import { IdentityCryptoService } from '../sessions/crypto.service.js';
import {
  type ResolvedAuthenticatedStaff,
  StaffSessionService,
} from '../sessions/staff-session.service.js';
import type {
  AcceptStaffInvitationDto,
  AuthenticatedStaffIdentityDto,
  StaffLoginRequestDto,
  StaffPasswordChangeDto,
} from './staff-auth.dto.js';

@Injectable()
export class StaffAuthService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(IdentityCryptoService) private readonly crypto: IdentityCryptoService,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(AuthRateLimiterService) private readonly rateLimiter: AuthRateLimiterService,
    @Inject(StaffSessionService) private readonly staffSessions: StaffSessionService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  projectAuthenticatedStaff(
    staff: ResolvedAuthenticatedStaff['staff'],
  ): AuthenticatedStaffIdentityDto {
    return {
      id: staff.id,
      firstName: staff.firstName,
      lastName: staff.lastName,
      fullName: staff.fullName,
      email: staff.email,
      phone: staff.phone,
      jobTitle: staff.jobTitle,
      department: staff.department,
      status: staff.status,
      isOwner: staff.isOwner,
      mfaEnrolled: staff.mfaEnrolled,
      primaryRoleId: staff.primaryRoleId,
      primaryRoleName: staff.primaryRoleName,
      additionalRoleIds: staff.additionalRoleIds,
      permissions: staff.permissions,
      locationScopeMode: staff.locationScopeMode,
      assignedLocationCodes: staff.assignedLocationCodes,
      primaryLocationCode: staff.primaryLocationCode,
    };
  }

  async login(dto: StaffLoginRequestDto, req: Request & RequestWithCorrelation, res: Response) {
    const ip = this.rateLimiter.extractClientIp(req);
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.staffLoginIp, ip);

    const normalizedEmail = normalizeEmailAddress(dto.email);
    if (!normalizedEmail) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid administrative email address.',
      });
    }

    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.staffLoginIdentifier, normalizedEmail);

    const staff = await this.prisma.staffMemberRecord.findUnique({
      where: { normalizedEmail },
      include: {
        credential: true,
        roleAssignments: {
          include: { role: true },
        },
      },
    });

    if (!staff || !staff.credential) {
      await this.crypto.verifyAgainstDummyPassword(dto.password);
      await this.audit.record({
        eventType: 'staff.login.failed',
        category: 'security',
        actorType: 'anonymous',
        targetType: 'staff',
        description: 'Administrative login failed (unknown staff email).',
        outcome: 'failed',
        requestId: req.correlationId ?? null,
        ipAddress: ip,
      });
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid administrative email or password.',
      });
    }

    const policy = await this.staffSessions.readEffectiveSecurityPolicy();
    const now = new Date();

    if (staff.credential.lockedUntil && staff.credential.lockedUntil.getTime() > now.getTime()) {
      throw new ApplicationException({
        status: HttpStatus.TOO_MANY_REQUESTS,
        code: 'STAFF_ACCOUNT_LOCKED',
        message: 'Too many unsuccessful login attempts. Try again after the cooldown expires.',
        details: [{ field: 'retryAt', message: staff.credential.lockedUntil.toISOString() }],
      });
    }

    const validPassword = await this.crypto.verifyPassword(
      staff.credential.passwordHash,
      dto.password,
    );
    if (!validPassword) {
      const nextCount = staff.credential.failedLoginCount + 1;
      const lockedUntil =
        nextCount >= policy.maxLoginAttempts
          ? new Date(now.getTime() + policy.lockoutMinutes * 60_000)
          : null;
      await this.prisma.staffCredential.update({
        where: { id: staff.credential.id },
        data: {
          failedLoginCount: lockedUntil ? 0 : nextCount,
          lockedUntil,
        },
      });
      await this.audit.record({
        eventType: 'staff.login.failed',
        category: 'security',
        actorType: 'staff',
        actorStaffId: staff.id,
        actorLabel: `${staff.firstName} ${staff.lastName}`.trim(),
        targetType: 'staff',
        targetId: staff.id,
        description: 'Administrative login failed due to invalid password.',
        outcome: 'failed',
        requestId: req.correlationId ?? null,
        ipAddress: ip,
      });
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid administrative email or password.',
      });
    }

    const maybeUpgradedHash = this.crypto.needsPasswordRehash(staff.credential.passwordHash)
      ? await this.crypto.hashPassword(dto.password)
      : undefined;

    await this.prisma.staffCredential.update({
      where: { id: staff.credential.id },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        ...(maybeUpgradedHash ? { passwordHash: maybeUpgradedHash, passwordUpdatedAt: now } : {}),
      },
    });

    if (staff.status !== 'active') {
      await this.audit.record({
        eventType: 'staff.login.denied_status',
        category: 'security',
        actorType: 'staff',
        actorStaffId: staff.id,
        actorLabel: `${staff.firstName} ${staff.lastName}`.trim(),
        targetType: 'staff',
        targetId: staff.id,
        description: `Rejected administrative login because staff status is "${staff.status}".`,
        outcome: 'denied',
        requestId: req.correlationId ?? null,
        ipAddress: ip,
      });
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'STAFF_ACCOUNT_INACTIVE',
        message: 'Your administrative account is not active.',
      });
    }

    const activeRoleIds = staff.roleAssignments
      .filter(ra => !ra.role.isArchived)
      .map(ra => ra.roleId);
    const isOwner =
      staff.isOwner ||
      staff.roleAssignments.some(ra => !ra.role.isArchived && ra.role.kind === 'system_owner');

    const requiresMfa = this.staffSessions.isMfaRequiredForStaff(policy.mfaPolicy, {
      isOwner,
      roleIds: activeRoleIds,
      mfaEnrolled: staff.mfaEnrolled,
    });

    const fullName = `${staff.firstName} ${staff.lastName}`.trim();

    if (requiresMfa) {
      const purpose = staff.mfaEnrolled ? 'mfa_challenge' : 'mfa_enroll';
      const preauth = await this.staffSessions.createPreauthSession(staff.id, purpose, req);
      this.cookies.setStaffPreauthCookies(res, {
        rawToken: preauth.rawToken,
        csrfToken: preauth.csrfToken,
        expiresAt: preauth.session.idleExpiresAt,
      });

      await this.audit.record({
        eventType:
          purpose === 'mfa_enroll'
            ? 'staff.login.mfa_enrollment_required'
            : 'staff.login.mfa_challenge_required',
        category: 'security',
        actorType: 'staff',
        actorStaffId: staff.id,
        actorLabel: fullName,
        targetType: 'staff_session',
        targetId: preauth.session.id,
        description: `Password verified; issued restricted pre-authentication session for ${purpose}.`,
        outcome: 'success',
        requestId: req.correlationId ?? null,
        ipAddress: ip,
      });

      return {
        status:
          purpose === 'mfa_enroll'
            ? ('mfa_enrollment_required' as const)
            : ('mfa_challenge_required' as const),
        preauthStaff: {
          id: staff.id,
          fullName,
          email: staff.email,
          mfaEnrolled: staff.mfaEnrolled,
        },
        expiresAt: preauth.session.idleExpiresAt.toISOString(),
        csrfToken: preauth.csrfToken,
      };
    }

    // Only reachable when mfaPolicy === 'optional' AND staff is non-Owner AND not enrolled
    const full = await this.staffSessions.createFullSession(staff.id, req, {
      mfaVerified: false,
    });
    const effectiveExpiresAt =
      full.session.idleExpiresAt.getTime() < full.session.absoluteExpiresAt.getTime()
        ? full.session.idleExpiresAt
        : full.session.absoluteExpiresAt;

    this.cookies.setStaffSessionCookies(res, {
      rawToken: full.rawToken,
      csrfToken: full.csrfToken,
      expiresAt: effectiveExpiresAt,
    });

    // Build hydrated projection
    req.headers.cookie = `jtz_staff_sid=${encodeURIComponent(full.rawToken)}`;
    const hydrated = await this.staffSessions.validateFullRequestSession(req, {
      enforceCsrfOnMutation: false,
    });

    await this.audit.record({
      eventType: 'staff.login.succeeded',
      category: 'security',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: fullName,
      targetType: 'staff_session',
      targetId: full.session.id,
      description: 'Staff member signed in (optional MFA policy).',
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: ip,
    });

    return {
      status: 'authenticated' as const,
      staff: hydrated ? this.projectAuthenticatedStaff(hydrated.staff) : undefined,
      expiresAt: effectiveExpiresAt.toISOString(),
      csrfToken: full.csrfToken,
    };
  }

  async validateInvitationToken(rawToken: string, req: Request) {
    const ip = this.rateLimiter.extractClientIp(req);
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.staffInvitationAccept, ip);

    const tokenDigest = this.crypto.sha256Hex(rawToken.trim());
    const invitation = await this.prisma.staffInvitationRecord.findUnique({
      where: { tokenDigest },
      include: { role: true },
    });

    if (!invitation || invitation.status !== 'pending') {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVITATION_INVALID',
        message: 'This staff invitation is invalid, revoked, or has already been accepted.',
      });
    }

    if (invitation.expiresAt.getTime() <= Date.now()) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVITATION_EXPIRED',
        message: 'This staff invitation has expired. Ask an administrator to resend it.',
      });
    }

    return {
      valid: true,
      email: invitation.email,
      firstName: invitation.firstName,
      lastName: invitation.lastName,
      jobTitle: invitation.jobTitle,
      department: invitation.department,
      roleName: invitation.role.name,
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }

  async acceptInvitation(
    dto: AcceptStaffInvitationDto,
    req: Request & RequestWithCorrelation,
    res: Response,
  ) {
    const ip = this.rateLimiter.extractClientIp(req);
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.staffInvitationAccept, ip);

    const policy = await this.staffSessions.readEffectiveSecurityPolicy();
    const pwValidation = validatePasswordStrength(dto.password, policy.passwordMinLength);
    if (!pwValidation.valid) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'PASSWORD_POLICY_VIOLATION',
        message: pwValidation.message,
      });
    }

    const tokenDigest = this.crypto.sha256Hex(dto.token.trim());
    const invitation = await this.prisma.staffInvitationRecord.findUnique({
      where: { tokenDigest },
      include: { role: true },
    });

    if (!invitation || invitation.status !== 'pending') {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVITATION_INVALID',
        message: 'This staff invitation is invalid, revoked, or has already been accepted.',
      });
    }

    const now = new Date();
    if (invitation.expiresAt.getTime() <= now.getTime()) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVITATION_EXPIRED',
        message: 'This staff invitation has expired.',
      });
    }

    if (invitation.role.isArchived) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'INVITATION_ROLE_ARCHIVED',
        message: 'The role assigned to this invitation is no longer active.',
      });
    }

    const firstName = sanitizePlainText(dto.firstName ?? invitation.firstName, 80);
    const lastName = sanitizePlainText(dto.lastName ?? invitation.lastName, 80);
    const normalizedPhone = dto.phone?.trim()
      ? normalizeTanzaniaPhone(dto.phone)
      : (invitation.normalizedPhone ?? undefined);
    if (dto.phone?.trim() && !normalizedPhone) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid Tanzanian phone number.',
      });
    }

    const passwordHash = await this.crypto.hashPassword(dto.password);
    const isOwner = invitation.role.kind === 'system_owner';

    const accepted = await this.prisma.executeTransaction(async tx => {
      const consumed = await tx.staffInvitationRecord.updateMany({
        where: {
          id: invitation.id,
          status: 'pending',
          expiresAt: { gt: now },
        },
        data: {
          status: 'accepted',
          acceptedAt: now,
        },
      });

      if (consumed.count !== 1) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'INVITATION_REPLAYED',
          message: 'This staff invitation has already been accepted.',
        });
      }

      const existingStaff = await tx.staffMemberRecord.findUnique({
        where: { normalizedEmail: invitation.normalizedEmail },
      });
      if (existingStaff && existingStaff.status !== 'invited') {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'STAFF_EMAIL_EXISTS',
          message: 'An administrative account already exists for this email address.',
        });
      }

      const staff = existingStaff
        ? await tx.staffMemberRecord.update({
            where: { id: existingStaff.id },
            data: {
              firstName,
              lastName,
              normalizedPhone: normalizedPhone ?? null,
              jobTitle: invitation.jobTitle,
              department: invitation.department,
              status: 'active',
              isOwner,
              locationScopeMode: isOwner ? 'all' : invitation.locationScopeMode,
              primaryLocationCode: invitation.primaryLocationCode,
            },
          })
        : await tx.staffMemberRecord.create({
            data: {
              firstName,
              lastName,
              email: invitation.email,
              normalizedEmail: invitation.normalizedEmail,
              normalizedPhone: normalizedPhone ?? null,
              jobTitle: invitation.jobTitle,
              department: invitation.department,
              status: 'active',
              isOwner,
              locationScopeMode: isOwner ? 'all' : invitation.locationScopeMode,
              primaryLocationCode: invitation.primaryLocationCode,
            },
          });

      await tx.staffCredential.upsert({
        where: { staffId: staff.id },
        update: { passwordHash, algorithm: 'argon2id', passwordUpdatedAt: now },
        create: { staffId: staff.id, passwordHash, algorithm: 'argon2id', passwordUpdatedAt: now },
      });

      await tx.staffRoleAssignment.deleteMany({ where: { staffId: staff.id } });
      await tx.staffRoleAssignment.create({
        data: {
          staffId: staff.id,
          roleId: invitation.roleId,
          isPrimary: true,
          assignedByStaffId: invitation.invitedByStaffId,
        },
      });

      await tx.staffLocationScope.deleteMany({ where: { staffId: staff.id } });
      const locCodes =
        invitation.assignedLocationCodes.length > 0
          ? [...new Set(invitation.assignedLocationCodes)]
          : invitation.primaryLocationCode
            ? [invitation.primaryLocationCode]
            : [];
      if (locCodes.length > 0) {
        await tx.staffLocationScope.createMany({
          data: locCodes.map(code => ({
            staffId: staff.id,
            locationCode: code,
            isPrimary: code === invitation.primaryLocationCode,
          })),
        });
      }

      await tx.staffInvitationRecord.update({
        where: { id: invitation.id },
        data: { acceptedStaffId: staff.id },
      });

      const requiresMfa = this.staffSessions.isMfaRequiredForStaff(policy.mfaPolicy, {
        isOwner,
        roleIds: [invitation.roleId],
        mfaEnrolled: false,
      });

      await this.audit.record(
        {
          eventType: 'staff.invitation.accepted',
          category: 'staff',
          actorType: 'staff',
          actorStaffId: staff.id,
          actorLabel: `${staff.firstName} ${staff.lastName}`.trim(),
          actorRoleLabel: invitation.role.name,
          targetType: 'staff_invitation',
          targetId: invitation.id,
          targetLabel: invitation.reference,
          description: `Accepted staff invitation ${invitation.reference} into role "${invitation.role.name}".`,
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: ip,
        },
        tx,
      );

      if (requiresMfa) {
        const preauth = await this.staffSessions.createPreauthSession(
          staff.id,
          'mfa_enroll',
          req,
          tx,
        );
        return { mode: 'preauth' as const, staff, preauth };
      }

      const full = await this.staffSessions.createFullSession(
        staff.id,
        req,
        { mfaVerified: false },
        tx,
      );
      return { mode: 'full' as const, staff, full };
    });

    if (accepted.mode === 'preauth') {
      this.cookies.setStaffPreauthCookies(res, {
        rawToken: accepted.preauth.rawToken,
        csrfToken: accepted.preauth.csrfToken,
        expiresAt: accepted.preauth.session.idleExpiresAt,
      });
      return {
        status: 'mfa_enrollment_required' as const,
        preauthStaff: {
          id: accepted.staff.id,
          fullName: `${accepted.staff.firstName} ${accepted.staff.lastName}`.trim(),
          email: accepted.staff.email,
          mfaEnrolled: false,
        },
        expiresAt: accepted.preauth.session.idleExpiresAt.toISOString(),
        csrfToken: accepted.preauth.csrfToken,
      };
    }

    const effectiveExpiresAt =
      accepted.full.session.idleExpiresAt.getTime() <
      accepted.full.session.absoluteExpiresAt.getTime()
        ? accepted.full.session.idleExpiresAt
        : accepted.full.session.absoluteExpiresAt;

    this.cookies.setStaffSessionCookies(res, {
      rawToken: accepted.full.rawToken,
      csrfToken: accepted.full.csrfToken,
      expiresAt: effectiveExpiresAt,
    });

    return {
      status: 'authenticated' as const,
      expiresAt: effectiveExpiresAt.toISOString(),
      csrfToken: accepted.full.csrfToken,
    };
  }

  async changeOwnPassword(
    ctx: ResolvedAuthenticatedStaff,
    dto: StaffPasswordChangeDto,
    req: Request & RequestWithCorrelation,
    res: Response,
  ) {
    if (dto.currentPassword === dto.newPassword) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'PASSWORD_UNCHANGED',
        message: 'Choose a new password different from your current password.',
      });
    }

    const policy = await this.staffSessions.readEffectiveSecurityPolicy();
    const pwValidation = validatePasswordStrength(dto.newPassword, policy.passwordMinLength);
    if (!pwValidation.valid) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'PASSWORD_POLICY_VIOLATION',
        message: pwValidation.message,
      });
    }

    const cred = await this.prisma.staffCredential.findUnique({
      where: { staffId: ctx.staff.id },
    });
    if (!cred || !(await this.crypto.verifyPassword(cred.passwordHash, dto.currentPassword))) {
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'INVALID_CREDENTIALS',
        message: 'Current password is incorrect.',
      });
    }

    const newHash = await this.crypto.hashPassword(dto.newPassword);
    const rotated = await this.prisma.executeTransaction(async tx => {
      await tx.staffCredential.update({
        where: { id: cred.id },
        data: { passwordHash: newHash, passwordUpdatedAt: new Date() },
      });
      await this.staffSessions.revokeAllStaffSessions(
        ctx.staff.id,
        'password_changed',
        undefined,
        tx,
      );
      const nextSession = await this.staffSessions.createFullSession(
        ctx.staff.id,
        req,
        { mfaVerified: Boolean(ctx.session.mfaVerifiedAt) },
        tx,
      );
      await this.audit.record(
        {
          eventType: 'staff.password.changed',
          category: 'security',
          actorType: 'staff',
          actorStaffId: ctx.staff.id,
          actorLabel: ctx.staff.fullName,
          actorRoleLabel: ctx.staff.primaryRoleName,
          targetType: 'staff',
          targetId: ctx.staff.id,
          description: 'Staff member changed password and revoked other sessions.',
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return nextSession;
    });

    const effectiveExpiresAt =
      rotated.session.idleExpiresAt.getTime() < rotated.session.absoluteExpiresAt.getTime()
        ? rotated.session.idleExpiresAt
        : rotated.session.absoluteExpiresAt;

    this.cookies.setStaffSessionCookies(res, {
      rawToken: rotated.rawToken,
      csrfToken: rotated.csrfToken,
      expiresAt: effectiveExpiresAt,
    });

    return {
      csrfToken: rotated.csrfToken,
      expiresAt: effectiveExpiresAt.toISOString(),
    };
  }
}
