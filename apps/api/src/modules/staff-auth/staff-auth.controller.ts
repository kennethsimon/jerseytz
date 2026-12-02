import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import {
  type AuthenticatedExpressRequest,
  CurrentStaff,
  StaffAuthenticatedOnly,
  StaffPreauthOrFull,
} from '../permissions/auth.decorators.js';
import { SecurityAuditService } from '../security-audit/security-audit.service.js';
import { CookieCsrfService } from '../sessions/cookie-csrf.service.js';
import {
  type ResolvedAuthenticatedStaff,
  StaffSessionService,
} from '../sessions/staff-session.service.js';
import {
  AcceptStaffInvitationDto,
  StaffLoginRequestDto,
  StaffLoginResponseDto,
  StaffMfaConfirmDto,
  StaffMfaConfirmResponseDto,
  StaffMfaEnrollSetupResponseDto,
  StaffMfaRecoveryDto,
  StaffPasswordChangeDto,
  ValidateStaffInvitationDto,
} from './staff-auth.dto.js';
import { StaffAuthService } from './staff-auth.service.js';
import { StaffMfaService } from './staff-mfa.service.js';

@ApiTags('Staff Authentication & MFA')
@Controller('auth/staff')
export class StaffAuthController {
  constructor(
    @Inject(StaffAuthService) private readonly auth: StaffAuthService,
    @Inject(StaffMfaService) private readonly mfa: StaffMfaService,
    @Inject(StaffSessionService) private readonly sessions: StaffSessionService,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate staff password and issue restricted MFA pre-auth or session',
  })
  @ApiOkResponse({ type: StaffLoginResponseDto })
  async login(
    @Body() dto: StaffLoginRequestDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StaffLoginResponseDto> {
    return this.auth.login(dto, req, res);
  }

  @Get('me')
  @StaffPreauthOrFull()
  @ApiCookieAuth('staffSessionCookie')
  @ApiOperation({ summary: 'Read current administrative session or pending MFA pre-auth stage' })
  async getMe(@Req() req: Request & AuthenticatedExpressRequest) {
    if (req.staffAuth) {
      const ctx = req.staffAuth;
      const effectiveExpiresAt =
        ctx.session.idleExpiresAt.getTime() < ctx.session.absoluteExpiresAt.getTime()
          ? ctx.session.idleExpiresAt
          : ctx.session.absoluteExpiresAt;
      const policy = await this.sessions.readEffectiveSecurityPolicy();
      return {
        authenticated: true,
        stage: 'full' as const,
        staff: this.auth.projectAuthenticatedStaff(ctx.staff),
        expiresAt: effectiveExpiresAt.toISOString(),
        csrfToken: ctx.session.csrfSecret,
        securityPolicy: policy,
      };
    }

    if (req.staffPreauth) {
      const pre = req.staffPreauth;
      return {
        authenticated: false,
        stage: pre.preauthPurpose,
        preauthStaff: {
          id: pre.staffId,
          fullName: pre.fullName,
          email: pre.email,
          mfaEnrolled: pre.mfaEnrolled,
        },
        expiresAt: pre.session.idleExpiresAt.toISOString(),
        csrfToken: pre.session.csrfSecret,
      };
    }

    throw new ApplicationException({
      status: HttpStatus.UNAUTHORIZED,
      code: 'UNAUTHORIZED',
      message: 'Administrative authentication required.',
    });
  }

  @Post('logout')
  @StaffPreauthOrFull()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('staffSessionCookie')
  @ApiOperation({ summary: 'Revoke current administrative or pre-auth session and clear cookies' })
  async logout(
    @Req() req: Request & RequestWithCorrelation & AuthenticatedExpressRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const sessionId = req.staffAuth?.session.id ?? req.staffPreauth?.session.id;
    const staffId = req.staffAuth?.staff.id ?? req.staffPreauth?.staffId;
    const label = req.staffAuth?.staff.fullName ?? req.staffPreauth?.fullName ?? 'Staff';

    if (sessionId) {
      await this.sessions.revokeSessionById(sessionId, 'staff_logout', staffId);
      await this.audit.record({
        eventType: 'staff.logout',
        category: 'security',
        actorType: 'staff',
        actorStaffId: staffId ?? null,
        actorLabel: label,
        targetType: 'staff_session',
        targetId: sessionId,
        description: 'Staff member signed out.',
        outcome: 'success',
        requestId: req.correlationId ?? null,
        ipAddress: req.ip ?? null,
      });
    }
    this.cookies.clearStaffSessionCookies(res);
  }

  @Post('logout-all')
  @StaffAuthenticatedOnly()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('staffSessionCookie')
  @ApiOperation({
    summary:
      'Revoke all active administrative sessions across devices for the current staff member',
  })
  async logoutAll(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.sessions.revokeAllStaffSessions(ctx.staff.id, 'staff_logout_all');
    await this.audit.record({
      eventType: 'staff.logout_all',
      category: 'security',
      actorType: 'staff',
      actorStaffId: ctx.staff.id,
      actorLabel: ctx.staff.fullName,
      actorRoleLabel: ctx.staff.primaryRoleName,
      targetType: 'staff',
      targetId: ctx.staff.id,
      description: 'Staff member revoked all active sessions across devices.',
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
    });
    this.cookies.clearStaffSessionCookies(res);
  }

  @Post('password/change')
  @StaffAuthenticatedOnly()
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('staffSessionCookie')
  @ApiOperation({
    summary: 'Change authenticated staff password and rotate administrative session',
  })
  async changePassword(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Body() dto: StaffPasswordChangeDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.changeOwnPassword(ctx, dto, req, res);
  }

  @Post('mfa/enroll')
  @StaffPreauthOrFull()
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('staffSessionCookie')
  @ApiOperation({ summary: 'Provision encrypted TOTP MFA secret and QR setup URI' })
  @ApiOkResponse({ type: StaffMfaEnrollSetupResponseDto })
  async enrollMfa(
    @Req() req: Request & RequestWithCorrelation & AuthenticatedExpressRequest,
  ): Promise<StaffMfaEnrollSetupResponseDto> {
    const target = req.staffPreauth
      ? {
          staffId: req.staffPreauth.staffId,
          email: req.staffPreauth.email,
          mfaEnrolled: req.staffPreauth.mfaEnrolled,
        }
      : req.staffAuth
        ? {
            staffId: req.staffAuth.staff.id,
            email: req.staffAuth.staff.email,
            mfaEnrolled: req.staffAuth.staff.mfaEnrolled,
          }
        : null;

    if (!target) {
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'UNAUTHORIZED',
        message: 'Administrative authentication required.',
      });
    }

    return this.mfa.beginEnrollment(target, req);
  }

  @Post('mfa/enroll/confirm')
  @StaffPreauthOrFull()
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('staffSessionCookie')
  @ApiOperation({
    summary: 'Confirm TOTP MFA enrollment, issue 10 single-use recovery codes, and elevate session',
  })
  @ApiOkResponse({ type: StaffMfaConfirmResponseDto })
  async confirmMfaEnrollment(
    @Body() dto: StaffMfaConfirmDto,
    @Req() req: Request & RequestWithCorrelation & AuthenticatedExpressRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StaffMfaConfirmResponseDto> {
    const target = req.staffPreauth
      ? {
          staffId: req.staffPreauth.staffId,
          email: req.staffPreauth.email,
          preauthSessionId: req.staffPreauth.session.id,
        }
      : req.staffAuth
        ? {
            staffId: req.staffAuth.staff.id,
            email: req.staffAuth.staff.email,
            existingFullSessionId: req.staffAuth.session.id,
          }
        : null;

    if (!target) {
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'UNAUTHORIZED',
        message: 'Administrative authentication required.',
      });
    }

    const result = await this.mfa.confirmEnrollment(target, dto.code, req, res);
    req.headers.cookie = `jtz_staff_sid=${encodeURIComponent(result.rawToken)}`;
    const hydrated = await this.sessions.validateFullRequestSession(req, {
      enforceCsrfOnMutation: false,
    });

    return {
      status: 'authenticated',
      recoveryCodes: result.recoveryCodes,
      staff: this.auth.projectAuthenticatedStaff(hydrated!.staff),
      expiresAt: result.expiresAt,
      csrfToken: result.csrfToken,
    };
  }

  @Post('mfa/challenge')
  @StaffPreauthOrFull()
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('staffSessionCookie')
  @ApiOperation({
    summary: 'Complete TOTP MFA login challenge with replay protection and elevate to full session',
  })
  @ApiOkResponse({ type: StaffLoginResponseDto })
  async verifyMfaChallenge(
    @Body() dto: StaffMfaConfirmDto,
    @Req() req: Request & RequestWithCorrelation & AuthenticatedExpressRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StaffLoginResponseDto> {
    if (!req.staffPreauth || req.staffPreauth.preauthPurpose !== 'mfa_challenge') {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MFA_CHALLENGE_STAGE_REQUIRED',
        message: 'An active MFA challenge pre-authentication session is required.',
      });
    }

    const verified = await this.mfa.verifyLoginChallenge(req.staffPreauth, dto.code, req, res);
    req.headers.cookie = `jtz_staff_sid=${encodeURIComponent(verified.rawToken)}`;
    const hydrated = await this.sessions.validateFullRequestSession(req, {
      enforceCsrfOnMutation: false,
    });

    return {
      status: 'authenticated',
      staff: hydrated ? this.auth.projectAuthenticatedStaff(hydrated.staff) : undefined,
      expiresAt: verified.expiresAt,
      csrfToken: verified.csrfToken,
    };
  }

  @Post('mfa/recovery')
  @StaffPreauthOrFull()
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('staffSessionCookie')
  @ApiOperation({ summary: 'Authenticate MFA challenge using a single-use recovery code' })
  async verifyRecoveryCode(
    @Body() dto: StaffMfaRecoveryDto,
    @Req() req: Request & RequestWithCorrelation & AuthenticatedExpressRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!req.staffPreauth || req.staffPreauth.preauthPurpose !== 'mfa_challenge') {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MFA_CHALLENGE_STAGE_REQUIRED',
        message: 'An active MFA challenge pre-authentication session is required.',
      });
    }
    return this.mfa.verifyRecoveryCode(req.staffPreauth, dto.recoveryCode, req, res);
  }

  @Post('invitations/validate')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Validate a staff invitation token prior to displaying onboarding form',
  })
  async validateInvitation(@Body() dto: ValidateStaffInvitationDto, @Req() req: Request) {
    return this.auth.validateInvitationToken(dto.token, req);
  }

  @Post('invitations/accept')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Atomically accept a single-use staff invitation, set credentials, and start MFA enrollment',
  })
  async acceptInvitation(
    @Body() dto: AcceptStaffInvitationDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.acceptInvitation(dto, req, res);
  }
}
