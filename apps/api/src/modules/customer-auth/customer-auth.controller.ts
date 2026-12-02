import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import { CurrentCustomer, CustomerAuthenticated } from '../permissions/auth.decorators.js';
import { SecurityAuditService } from '../security-audit/security-audit.service.js';
import { CookieCsrfService } from '../sessions/cookie-csrf.service.js';
import {
  type ActiveCustomerContext,
  CustomerSessionService,
} from '../sessions/customer-session.service.js';
import {
  CustomerAuthSessionEnvelopeDto,
  CustomerLoginRequestDto,
  CustomerPasswordChangeDto,
  CustomerPasswordForgotDto,
  CustomerPasswordResetDto,
  CustomerRecoveryStatusResponseDto,
  CustomerRegisterRequestDto,
  CustomerRegisterResponseDto,
  CustomerVerificationRequestDto,
  CustomerVerifyConfirmDto,
  CustomerVerifyConfirmResponseDto,
  VerificationChallengeSummaryDto,
} from './customer-auth.dto.js';
import { CustomerAuthService } from './customer-auth.service.js';

@ApiTags('Customer Authentication')
@Controller('auth/customer')
export class CustomerAuthController {
  constructor(
    @Inject(CustomerAuthService) private readonly auth: CustomerAuthService,
    @Inject(CustomerSessionService) private readonly sessions: CustomerSessionService,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  @Post('register')
  @Public()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Register a customer account and initiate contact verification' })
  @ApiOkResponse({ type: CustomerRegisterResponseDto })
  async register(
    @Body() dto: CustomerRegisterRequestDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CustomerRegisterResponseDto> {
    return this.auth.register(dto, req, res);
  }

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate a customer using normalized email or Tanzania mobile number',
  })
  @ApiOkResponse({ type: CustomerAuthSessionEnvelopeDto })
  async login(
    @Body() dto: CustomerLoginRequestDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CustomerAuthSessionEnvelopeDto> {
    return this.auth.login(dto, req, res);
  }

  @Get('me')
  @CustomerAuthenticated()
  @ApiCookieAuth('customerSessionCookie')
  @ApiOperation({ summary: 'Read current authenticated customer profile and session metadata' })
  @ApiOkResponse({ type: CustomerAuthSessionEnvelopeDto })
  getMe(@CurrentCustomer() ctx: ActiveCustomerContext): CustomerAuthSessionEnvelopeDto {
    const effectiveExpiresAt =
      ctx.session.idleExpiresAt.getTime() < ctx.session.absoluteExpiresAt.getTime()
        ? ctx.session.idleExpiresAt
        : ctx.session.absoluteExpiresAt;
    return {
      customer: this.auth.projectCustomer(ctx.customer),
      expiresAt: effectiveExpiresAt.toISOString(),
      csrfToken: ctx.session.csrfSecret,
    };
  }

  @Post('logout')
  @CustomerAuthenticated()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('customerSessionCookie')
  @ApiOperation({ summary: 'Revoke current customer session and clear cookies' })
  async logout(
    @CurrentCustomer() ctx: ActiveCustomerContext,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.sessions.revokeSessionById(ctx.session.id, 'customer_logout', ctx.customer.id);
    await this.audit.record({
      eventType: 'customer.logout',
      category: 'security',
      actorType: 'customer',
      actorCustomerId: ctx.customer.id,
      actorLabel: `${ctx.customer.firstName} ${ctx.customer.lastName}`.trim(),
      targetType: 'customer_session',
      targetId: ctx.session.id,
      description: 'Customer signed out of current session.',
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
    });
    this.cookies.clearCustomerSessionCookies(res);
  }

  @Post('logout-all')
  @CustomerAuthenticated()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('customerSessionCookie')
  @ApiOperation({
    summary: 'Revoke all active sessions for the authenticated customer across devices',
  })
  async logoutAll(
    @CurrentCustomer() ctx: ActiveCustomerContext,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.sessions.revokeAllCustomerSessions(ctx.customer.id, 'customer_logout_all');
    await this.audit.record({
      eventType: 'customer.logout_all',
      category: 'security',
      actorType: 'customer',
      actorCustomerId: ctx.customer.id,
      actorLabel: `${ctx.customer.firstName} ${ctx.customer.lastName}`.trim(),
      targetType: 'customer',
      targetId: ctx.customer.id,
      description: 'Customer revoked all active sessions across devices.',
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
    });
    this.cookies.clearCustomerSessionCookies(res);
  }

  @Get('verification/challenge')
  @Public()
  @ApiOperation({
    summary: 'Inspect active bound verification challenge metadata (masked destination only)',
  })
  @ApiOkResponse({ type: VerificationChallengeSummaryDto })
  async getVerificationChallenge(@Req() req: Request) {
    const challenge = await this.auth.readCurrentChallenge(req);
    return { challenge };
  }

  @Post('verification/resend')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resend active verification code after cooldown' })
  @ApiOkResponse({ type: CustomerRegisterResponseDto })
  async resendVerification(
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.resendActiveChallenge(req, res);
  }

  @Post('verification/confirm')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm bound verification code (registration, contact change, or recovery)',
  })
  @ApiOkResponse({ type: CustomerVerifyConfirmResponseDto })
  async confirmVerification(
    @Body() dto: CustomerVerifyConfirmDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CustomerVerifyConfirmResponseDto> {
    return this.auth.confirmChallenge(dto.code, req, res);
  }

  @Post('verification/email/request')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request or resend customer email verification challenge' })
  @ApiOkResponse({ type: CustomerRegisterResponseDto })
  async requestEmailVerification(
    @Body() dto: CustomerVerificationRequestDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.requestChannelVerification('email', dto.destination, req, res);
  }

  @Post('verification/email/confirm')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm customer email verification OTP' })
  @ApiOkResponse({ type: CustomerVerifyConfirmResponseDto })
  async confirmEmailVerification(
    @Body() dto: CustomerVerifyConfirmDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CustomerVerifyConfirmResponseDto> {
    return this.auth.confirmChallenge(dto.code, req, res, 'email');
  }

  @Post('verification/phone/request')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Request or resend customer Tanzania mobile phone verification challenge',
  })
  @ApiOkResponse({ type: CustomerRegisterResponseDto })
  async requestPhoneVerification(
    @Body() dto: CustomerVerificationRequestDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.requestChannelVerification('phone', dto.destination, req, res);
  }

  @Post('verification/phone/confirm')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm customer phone verification OTP' })
  @ApiOkResponse({ type: CustomerVerifyConfirmResponseDto })
  async confirmPhoneVerification(
    @Body() dto: CustomerVerifyConfirmDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CustomerVerifyConfirmResponseDto> {
    return this.auth.confirmChallenge(dto.code, req, res, 'phone');
  }

  @Post('password/forgot')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Initiate enumeration-safe password recovery on a verified contact channel',
  })
  @ApiOkResponse({ type: CustomerRegisterResponseDto })
  async forgotPassword(
    @Body() dto: CustomerPasswordForgotDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.requestPasswordRecovery(dto, req, res);
  }

  @Get('password/recovery-session')
  @Public()
  @ApiOperation({ summary: 'Check status of bound password recovery grant' })
  @ApiOkResponse({ type: CustomerRecoveryStatusResponseDto })
  async getRecoverySession(
    @Req() req: Request,
    @Query('token') token?: string,
  ): Promise<CustomerRecoveryStatusResponseDto> {
    return this.auth.readRecoverySession(req, token);
  }

  @Post('password/reset')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Atomically consume single-use recovery grant, update password, and revoke sessions',
  })
  async resetPassword(
    @Body() dto: CustomerPasswordResetDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.resetPassword(dto, req, res);
  }

  @Post('password/change')
  @CustomerAuthenticated()
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('customerSessionCookie')
  @ApiOperation({
    summary: 'Change authenticated customer password after verifying current password',
  })
  async changePassword(
    @CurrentCustomer() ctx: ActiveCustomerContext,
    @Body() dto: CustomerPasswordChangeDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.changePassword(ctx, dto, req, res);
  }
}
