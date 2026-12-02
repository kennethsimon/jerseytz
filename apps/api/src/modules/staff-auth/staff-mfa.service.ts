import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { SecurityAuditService } from '../security-audit/security-audit.service.js';
import { AUTH_RATE_RULES, AuthRateLimiterService } from '../sessions/auth-rate-limiter.service.js';
import { CookieCsrfService } from '../sessions/cookie-csrf.service.js';
import { IdentityCryptoService } from '../sessions/crypto.service.js';
import {
  type ResolvedAuthenticatedStaff,
  type ResolvedPreauthStaff,
  StaffSessionService,
} from '../sessions/staff-session.service.js';

const MFA_ISSUER = 'JerseyTZ Admin';
const MFA_MAX_FAILED_ATTEMPTS = 5;
const MFA_LOCKOUT_MS = 10 * 60_000;
const RECENT_AUTH_WINDOW_MS = 15 * 60_000;

@Injectable()
export class StaffMfaService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(IdentityCryptoService) private readonly crypto: IdentityCryptoService,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(AuthRateLimiterService) private readonly rateLimiter: AuthRateLimiterService,
    @Inject(StaffSessionService) private readonly staffSessions: StaffSessionService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  private buildTotp(base32Secret: string, accountName: string): OTPAuth.TOTP {
    return new OTPAuth.TOTP({
      issuer: MFA_ISSUER,
      label: accountName,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(base32Secret),
    });
  }

  async beginEnrollment(
    target: { staffId: string; email: string; mfaEnrolled: boolean },
    req: Request & RequestWithCorrelation,
  ) {
    if (target.mfaEnrolled) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'MFA_ALREADY_ENROLLED',
        message: 'Multi-factor authentication is already enrolled for this account.',
      });
    }

    // Make enrollment setup idempotent across React StrictMode double-mounts or page refreshes
    // within a 10-minute window while still unverified.
    const existingPending = await this.prisma.staffMfaCredential.findUnique({
      where: { staffId: target.staffId },
    });
    const hasRecentPending =
      existingPending &&
      existingPending.verifiedAt === null &&
      Date.now() - existingPending.updatedAt.getTime() < 10 * 60_000;

    let base32Secret: string;
    if (hasRecentPending) {
      base32Secret = this.crypto.decryptMfaSecret(existingPending.encryptedSecret);
    } else {
      const secret = new OTPAuth.Secret({ size: 20 });
      base32Secret = secret.base32;
      const encryptedSecret = this.crypto.encryptMfaSecret(base32Secret);

      await this.prisma.staffMfaCredential.upsert({
        where: { staffId: target.staffId },
        update: {
          encryptedSecret,
          issuer: MFA_ISSUER,
          accountName: target.email,
          verifiedAt: null,
          lastUsedTimestep: null,
          failedChallengeCount: 0,
          challengeLockedUntil: null,
        },
        create: {
          staffId: target.staffId,
          encryptedSecret,
          issuer: MFA_ISSUER,
          accountName: target.email,
        },
      });
    }

    const totp = this.buildTotp(base32Secret, target.email);
    const otpauthUri = totp.toString();
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 220,
    });

    await this.audit.record({
      eventType: 'staff.mfa.enrollment_started',
      category: 'security',
      actorType: 'staff',
      actorStaffId: target.staffId,
      actorLabel: target.email,
      targetType: 'staff',
      targetId: target.staffId,
      description: 'Initiated TOTP multi-factor authentication enrollment.',
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
    });

    return {
      qrCodeDataUrl,
      manualSetupKey: base32Secret,
      otpauthUri,
      issuer: MFA_ISSUER,
      accountName: target.email,
    };
  }

  async confirmEnrollment(
    target: {
      staffId: string;
      email: string;
      preauthSessionId?: string;
      existingFullSessionId?: string;
    },
    rawCode: string,
    req: Request & RequestWithCorrelation,
    res: Response,
  ) {
    const cleanCode = rawCode.replace(/[\s-]/g, '');
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.staffMfaChallenge, target.staffId);

    const mfaRecord = await this.prisma.staffMfaCredential.findUnique({
      where: { staffId: target.staffId },
    });
    if (!mfaRecord) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MFA_ENROLLMENT_NOT_STARTED',
        message: 'Start MFA enrollment before confirming a code.',
      });
    }
    if (mfaRecord.verifiedAt !== null) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'MFA_ALREADY_ENROLLED',
        message: 'Multi-factor authentication has already been confirmed.',
      });
    }

    const secretBase32 = this.crypto.decryptMfaSecret(mfaRecord.encryptedSecret);
    const totp = this.buildTotp(secretBase32, mfaRecord.accountName);
    const nowMs = Date.now();
    const delta = totp.validate({ token: cleanCode, timestamp: nowMs, window: 1 });

    if (delta === null) {
      await this.audit.record({
        eventType: 'staff.mfa.enrollment_failed',
        category: 'security',
        actorType: 'staff',
        actorStaffId: target.staffId,
        actorLabel: target.email,
        targetType: 'staff',
        targetId: target.staffId,
        description: 'Rejected invalid TOTP code during MFA enrollment confirmation.',
        outcome: 'failed',
        requestId: req.correlationId ?? null,
        ipAddress: req.ip ?? null,
      });
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MFA_CODE_INVALID',
        message: 'Invalid 6-digit authenticator code.',
      });
    }

    const usedTimestep = BigInt(Math.floor(nowMs / 30_000) + delta);
    const generatedRecovery = this.crypto.generateRecoveryCodes(target.staffId, 10);
    const now = new Date(nowMs);

    const elevated = await this.prisma.executeTransaction(async tx => {
      const updatedMfa = await tx.staffMfaCredential.updateMany({
        where: { id: mfaRecord.id, verifiedAt: null },
        data: {
          verifiedAt: now,
          lastUsedTimestep: usedTimestep,
          failedChallengeCount: 0,
          challengeLockedUntil: null,
        },
      });
      if (updatedMfa.count !== 1) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'MFA_ALREADY_ENROLLED',
          message: 'Multi-factor authentication was already confirmed.',
        });
      }

      await tx.staffMemberRecord.update({
        where: { id: target.staffId },
        data: { mfaEnrolled: true, mfaEnrolledAt: now },
      });

      await tx.staffRecoveryCode.deleteMany({ where: { staffId: target.staffId } });
      await tx.staffRecoveryCode.createMany({
        data: generatedRecovery.map(rc => ({
          staffId: target.staffId,
          codeDigest: rc.codeDigest,
        })),
      });

      if (target.existingFullSessionId) {
        await tx.staffSession.updateMany({
          where: { id: target.existingFullSessionId, staffId: target.staffId, revokedAt: null },
          data: { revokedAt: now, revocationReason: 'mfa_enrolled_rotation' },
        });
      }

      const fullSession = await this.staffSessions.createFullSession(
        target.staffId,
        req,
        { mfaVerified: true, revokePreauthSessionId: target.preauthSessionId },
        tx,
      );

      await this.audit.record(
        {
          eventType: 'staff.mfa.enrolled',
          category: 'security',
          actorType: 'staff',
          actorStaffId: target.staffId,
          actorLabel: target.email,
          targetType: 'staff',
          targetId: target.staffId,
          description: 'Confirmed TOTP MFA enrollment and generated 10 recovery codes.',
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: req.ip ?? null,
        },
        tx,
      );

      return fullSession;
    });

    const effectiveExpiresAt =
      elevated.session.idleExpiresAt.getTime() < elevated.session.absoluteExpiresAt.getTime()
        ? elevated.session.idleExpiresAt
        : elevated.session.absoluteExpiresAt;

    this.cookies.setStaffSessionCookies(res, {
      rawToken: elevated.rawToken,
      csrfToken: elevated.csrfToken,
      expiresAt: effectiveExpiresAt,
    });

    return {
      recoveryCodes: generatedRecovery.map(rc => rc.plainCode),
      rawToken: elevated.rawToken,
      csrfToken: elevated.csrfToken,
      expiresAt: effectiveExpiresAt.toISOString(),
    };
  }

  async verifyLoginChallenge(
    preauth: ResolvedPreauthStaff,
    rawCode: string,
    req: Request & RequestWithCorrelation,
    res: Response,
  ) {
    const cleanCode = rawCode.replace(/[\s-]/g, '');
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.staffMfaChallenge, preauth.staffId);

    const mfaRecord = await this.prisma.staffMfaCredential.findUnique({
      where: { staffId: preauth.staffId },
    });
    if (!mfaRecord || mfaRecord.verifiedAt === null) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MFA_NOT_ENROLLED',
        message: 'MFA enrollment has not been completed for this account.',
      });
    }

    const nowMs = Date.now();
    if (mfaRecord.challengeLockedUntil && mfaRecord.challengeLockedUntil.getTime() > nowMs) {
      throw new ApplicationException({
        status: HttpStatus.TOO_MANY_REQUESTS,
        code: 'MFA_CHALLENGE_LOCKED',
        message: 'Too many invalid MFA codes. Please wait a few minutes and try again.',
      });
    }

    const secretBase32 = this.crypto.decryptMfaSecret(mfaRecord.encryptedSecret);
    const totp = this.buildTotp(secretBase32, mfaRecord.accountName);
    const delta = totp.validate({ token: cleanCode, timestamp: nowMs, window: 1 });

    if (delta === null) {
      const nextCount = mfaRecord.failedChallengeCount + 1;
      const lockUntil =
        nextCount >= MFA_MAX_FAILED_ATTEMPTS ? new Date(nowMs + MFA_LOCKOUT_MS) : null;
      await this.prisma.staffMfaCredential.update({
        where: { id: mfaRecord.id },
        data: {
          failedChallengeCount: lockUntil ? 0 : nextCount,
          challengeLockedUntil: lockUntil,
        },
      });
      await this.audit.record({
        eventType: 'staff.mfa.challenge_failed',
        category: 'security',
        actorType: 'staff',
        actorStaffId: preauth.staffId,
        actorLabel: preauth.fullName,
        targetType: 'staff',
        targetId: preauth.staffId,
        description: 'Failed TOTP MFA login challenge.',
        outcome: 'failed',
        requestId: req.correlationId ?? null,
        ipAddress: req.ip ?? null,
      });
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'MFA_CODE_INVALID',
        message: 'Invalid 6-digit authenticator code.',
      });
    }

    const candidateTimestep = BigInt(Math.floor(nowMs / 30_000) + delta);
    if (mfaRecord.lastUsedTimestep !== null && candidateTimestep <= mfaRecord.lastUsedTimestep) {
      await this.audit.record({
        eventType: 'staff.mfa.replay_blocked',
        category: 'security',
        actorType: 'staff',
        actorStaffId: preauth.staffId,
        actorLabel: preauth.fullName,
        targetType: 'staff',
        targetId: preauth.staffId,
        description: 'Blocked replayed TOTP code within already-consumed timestep.',
        outcome: 'denied',
        requestId: req.correlationId ?? null,
        ipAddress: req.ip ?? null,
      });
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'MFA_CODE_REPLAYED',
        message: 'This authenticator code was already used. Wait for the next 30-second code.',
      });
    }

    const elevated = await this.prisma.executeTransaction(async tx => {
      const replayGuard = await tx.staffMfaCredential.updateMany({
        where: {
          id: mfaRecord.id,
          OR: [{ lastUsedTimestep: null }, { lastUsedTimestep: { lt: candidateTimestep } }],
        },
        data: {
          lastUsedTimestep: candidateTimestep,
          failedChallengeCount: 0,
          challengeLockedUntil: null,
        },
      });

      if (replayGuard.count !== 1) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'MFA_CODE_REPLAYED',
          message: 'This authenticator code was already used.',
        });
      }

      const fullSession = await this.staffSessions.createFullSession(
        preauth.staffId,
        req,
        { mfaVerified: true, revokePreauthSessionId: preauth.session.id },
        tx,
      );

      await this.audit.record(
        {
          eventType: 'staff.mfa.challenge_succeeded',
          category: 'security',
          actorType: 'staff',
          actorStaffId: preauth.staffId,
          actorLabel: preauth.fullName,
          targetType: 'staff_session',
          targetId: fullSession.session.id,
          description: 'Completed TOTP MFA challenge and issued administrative session.',
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: req.ip ?? null,
        },
        tx,
      );

      return fullSession;
    });

    const effectiveExpiresAt =
      elevated.session.idleExpiresAt.getTime() < elevated.session.absoluteExpiresAt.getTime()
        ? elevated.session.idleExpiresAt
        : elevated.session.absoluteExpiresAt;

    this.cookies.setStaffSessionCookies(res, {
      rawToken: elevated.rawToken,
      csrfToken: elevated.csrfToken,
      expiresAt: effectiveExpiresAt,
    });

    return {
      rawToken: elevated.rawToken,
      csrfToken: elevated.csrfToken,
      expiresAt: effectiveExpiresAt.toISOString(),
    };
  }

  async verifyRecoveryCode(
    preauth: ResolvedPreauthStaff,
    rawRecoveryCode: string,
    req: Request & RequestWithCorrelation,
    res: Response,
  ) {
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.staffMfaChallenge, preauth.staffId);
    const codeDigest = this.crypto.hashRecoveryCode(preauth.staffId, rawRecoveryCode);
    const now = new Date();

    const elevated = await this.prisma.executeTransaction(async tx => {
      const consumed = await tx.staffRecoveryCode.updateMany({
        where: {
          staffId: preauth.staffId,
          codeDigest,
          usedAt: null,
        },
        data: { usedAt: now },
      });

      if (consumed.count !== 1) {
        await this.audit.record(
          {
            eventType: 'staff.mfa.recovery_code_failed',
            category: 'security',
            actorType: 'staff',
            actorStaffId: preauth.staffId,
            actorLabel: preauth.fullName,
            targetType: 'staff',
            targetId: preauth.staffId,
            description: 'Rejected invalid or already-used MFA recovery code.',
            outcome: 'failed',
            requestId: req.correlationId ?? null,
            ipAddress: req.ip ?? null,
          },
          tx,
        );
        throw new ApplicationException({
          status: HttpStatus.UNAUTHORIZED,
          code: 'RECOVERY_CODE_INVALID',
          message: 'Invalid or already-used recovery code.',
        });
      }

      const remaining = await tx.staffRecoveryCode.count({
        where: { staffId: preauth.staffId, usedAt: null },
      });

      const fullSession = await this.staffSessions.createFullSession(
        preauth.staffId,
        req,
        { mfaVerified: true, revokePreauthSessionId: preauth.session.id },
        tx,
      );

      await this.audit.record(
        {
          eventType: 'staff.mfa.recovery_code_used',
          category: 'security',
          actorType: 'staff',
          actorStaffId: preauth.staffId,
          actorLabel: preauth.fullName,
          targetType: 'staff_session',
          targetId: fullSession.session.id,
          description: `Authenticated using single-use MFA recovery code (${remaining} remaining).`,
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: req.ip ?? null,
          metadata: { remainingRecoveryCodes: remaining },
        },
        tx,
      );

      return { ...fullSession, remaining };
    });

    const effectiveExpiresAt =
      elevated.session.idleExpiresAt.getTime() < elevated.session.absoluteExpiresAt.getTime()
        ? elevated.session.idleExpiresAt
        : elevated.session.absoluteExpiresAt;

    this.cookies.setStaffSessionCookies(res, {
      rawToken: elevated.rawToken,
      csrfToken: elevated.csrfToken,
      expiresAt: effectiveExpiresAt,
    });

    return {
      remainingRecoveryCodes: elevated.remaining,
      csrfToken: elevated.csrfToken,
      expiresAt: effectiveExpiresAt.toISOString(),
    };
  }

  async regenerateRecoveryCodes(
    ctx: ResolvedAuthenticatedStaff,
    currentPassword: string,
    req: Request & RequestWithCorrelation,
  ): Promise<{ recoveryCodes: string[] }> {
    const policy = await this.staffSessions.readEffectiveSecurityPolicy();
    if (
      policy.requireReauthForSensitiveActions &&
      Date.now() - ctx.session.lastAuthenticatedAt.getTime() > RECENT_AUTH_WINDOW_MS &&
      !currentPassword
    ) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'REAUTHENTICATION_REQUIRED',
        message: 'Confirm your current password to regenerate MFA recovery codes.',
      });
    }

    const cred = await this.prisma.staffCredential.findUnique({
      where: { staffId: ctx.staff.id },
    });
    if (!cred || !(await this.crypto.verifyPassword(cred.passwordHash, currentPassword))) {
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'INVALID_CREDENTIALS',
        message: 'Current password is incorrect.',
      });
    }

    if (!ctx.staff.mfaEnrolled) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MFA_NOT_ENROLLED',
        message: 'Enroll in MFA before generating recovery codes.',
      });
    }

    const generated = this.crypto.generateRecoveryCodes(ctx.staff.id, 10);

    await this.prisma.executeTransaction(async tx => {
      await tx.staffRecoveryCode.deleteMany({ where: { staffId: ctx.staff.id } });
      await tx.staffRecoveryCode.createMany({
        data: generated.map(rc => ({
          staffId: ctx.staff.id,
          codeDigest: rc.codeDigest,
        })),
      });
      await tx.staffSession.update({
        where: { id: ctx.session.id },
        data: { lastAuthenticatedAt: new Date() },
      });
      await this.audit.record(
        {
          eventType: 'staff.mfa.recovery_codes_regenerated',
          category: 'security',
          actorType: 'staff',
          actorStaffId: ctx.staff.id,
          actorLabel: ctx.staff.fullName,
          actorRoleLabel: ctx.staff.primaryRoleName,
          targetType: 'staff',
          targetId: ctx.staff.id,
          description: 'Invalidated previous MFA recovery codes and generated 10 fresh codes.',
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
    });

    return { recoveryCodes: generated.map(rc => rc.plainCode) };
  }
}
