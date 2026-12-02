import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma, type Customer } from '@prisma/client';
import type { Request, Response } from 'express';
import {
  normalizeEmailAddress,
  normalizeMobileMoneyPhone,
  parseNormalizedIdentifier,
  sanitizePlainText,
  validatePasswordStrength,
} from '@jerseytz/domain';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { SecurityAuditService } from '../security-audit/security-audit.service.js';
import { AUTH_RATE_RULES, AuthRateLimiterService } from '../sessions/auth-rate-limiter.service.js';
import { COOKIE_NAMES, CookieCsrfService } from '../sessions/cookie-csrf.service.js';
import { IdentityCryptoService } from '../sessions/crypto.service.js';
import {
  type ActiveCustomerContext,
  CustomerSessionService,
} from '../sessions/customer-session.service.js';
import {
  CHALLENGE_TTL_MS,
  CHALLENGE_RESEND_COOLDOWN_MS,
  VerificationChallengeService,
} from '../verification/verification.service.js';
import type {
  CustomerLoginRequestDto,
  CustomerPasswordChangeDto,
  CustomerPasswordForgotDto,
  CustomerPasswordResetDto,
  CustomerRegisterRequestDto,
  SafeCustomerProjectionDto,
  VerificationChallengeSummaryDto,
} from './customer-auth.dto.js';

const CUSTOMER_LOCKOUT_THRESHOLD = 5;
const CUSTOMER_LOCKOUT_MS = 15 * 60_000;

@Injectable()
export class CustomerAuthService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(IdentityCryptoService) private readonly crypto: IdentityCryptoService,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(AuthRateLimiterService) private readonly rateLimiter: AuthRateLimiterService,
    @Inject(CustomerSessionService) private readonly sessions: CustomerSessionService,
    @Inject(VerificationChallengeService)
    private readonly challenges: VerificationChallengeService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  projectCustomer(customer: Customer): SafeCustomerProjectionDto {
    return {
      id: customer.id,
      firstName: customer.firstName,
      lastName: customer.lastName,
      email: customer.normalizedEmail,
      phone: customer.normalizedPhone,
      emailVerified: Boolean(customer.emailVerifiedAt),
      phoneVerified: Boolean(customer.phoneVerifiedAt),
      status: customer.status,
      marketingConsent: customer.marketingConsent,
      createdAt: customer.createdAt.toISOString(),
    };
  }

  async register(
    dto: CustomerRegisterRequestDto,
    req: Request & RequestWithCorrelation,
    res: Response,
  ) {
    const ip = this.rateLimiter.extractClientIp(req);
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.customerRegisterIp, ip);

    const firstName = sanitizePlainText(dto.firstName, 80);
    const lastName = sanitizePlainText(dto.lastName, 80);
    const normalizedEmail = normalizeEmailAddress(dto.email);
    const normalizedPhone = normalizeMobileMoneyPhone(dto.phone);

    if (!firstName || !lastName) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'First name and last name are required.',
      });
    }
    if (!normalizedEmail) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid email address.',
        details: [{ field: 'email', message: 'Invalid email address.' }],
      });
    }
    if (!normalizedPhone) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid Tanzanian mobile number.',
        details: [{ field: 'phone', message: 'Invalid Tanzanian mobile number.' }],
      });
    }

    const pwValidation = validatePasswordStrength(dto.password);
    if (!pwValidation.valid) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'PASSWORD_POLICY_VIOLATION',
        message: pwValidation.message,
        details: [{ field: 'password', message: pwValidation.message }],
      });
    }

    const marketingConsent = dto.marketingConsent === true;
    const maskedEmail = this.challenges.maskDestination('email', normalizedEmail);

    // Check existing normalized identifiers without leaking account existence
    const existing = await this.prisma.customer.findFirst({
      where: {
        OR: [{ normalizedEmail }, { normalizedPhone }],
      },
    });

    if (existing) {
      await this.crypto.verifyAgainstDummyPassword(dto.password);
      await this.audit.record({
        eventType: 'customer.register.duplicate_suppressed',
        category: 'security',
        actorType: 'anonymous',
        targetType: 'customer',
        targetId: existing.id,
        targetLabel: maskedEmail,
        description:
          'Suppressed duplicate customer registration attempt with enumeration-safe response.',
        outcome: 'denied',
        requestId: req.correlationId ?? null,
        ipAddress: ip,
      });

      return this.buildSyntheticChallengeResponse(res, 'registration', 'email', maskedEmail);
    }

    const passwordHash = await this.crypto.hashPassword(dto.password);

    try {
      const created = await this.prisma.executeTransaction(async tx => {
        const customer = await tx.customer.create({
          data: {
            firstName,
            lastName,
            normalizedEmail,
            normalizedPhone,
            status: 'pending_verification',
            marketingConsent,
            marketingPreferences: {
              releases: marketingConsent,
              offers: marketingConsent,
              collections: false,
              news: false,
            },
            acceptedTermsVersion: dto.acceptedPolicies.termsVersion.trim(),
            acceptedPrivacyVersion: dto.acceptedPolicies.privacyVersion.trim(),
            acceptedPoliciesAt: new Date(),
          },
        });

        await tx.customerCredential.create({
          data: {
            customerId: customer.id,
            passwordHash,
            algorithm: 'argon2id',
          },
        });

        const issued = await this.challenges.issueChallenge(
          {
            customerId: customer.id,
            purpose: 'registration',
            channel: 'email',
            destination: normalizedEmail,
            requestId: req.correlationId,
          },
          tx,
        );

        await this.audit.record(
          {
            eventType: 'customer.registered',
            category: 'security',
            actorType: 'customer',
            actorCustomerId: customer.id,
            actorLabel: `${customer.firstName} ${customer.lastName}`.trim(),
            targetType: 'customer',
            targetId: customer.id,
            targetLabel: issued.maskedDestination,
            description: 'Customer registered account pending contact verification.',
            outcome: 'success',
            requestId: req.correlationId ?? null,
            ipAddress: ip,
            metadata: { marketingConsent },
          },
          tx,
        );

        return { customer, issued };
      });

      await this.challenges.dispatchChallengeNotification({
        channel: 'email',
        purpose: 'registration',
        destination: normalizedEmail,
        code: created.issued.rawOtpCode,
        requestId: req.correlationId,
      });

      const csrfToken = this.crypto.generateCsrfToken();
      this.cookies.setCustomerChallengeCookie(res, {
        bindingToken: created.issued.rawBindingToken,
        csrfToken,
      });

      return {
        status: 'verification_required' as const,
        challenge: {
          purpose: 'registration' as const,
          channel: 'email' as const,
          maskedDestination: created.issued.maskedDestination,
          expiresAt: created.issued.expiresAt.toISOString(),
          resendAt: created.issued.resendAvailableAt.toISOString(),
        },
        csrfToken,
      };
    } catch (error) {
      // Concurrent duplicate registration hitting PostgreSQL UNIQUE constraint -> return identical enumeration-safe response
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.buildSyntheticChallengeResponse(res, 'registration', 'email', maskedEmail);
      }
      throw error;
    }
  }

  private buildSyntheticChallengeResponse(
    res: Response,
    purpose: 'registration' | 'recovery',
    channel: 'email' | 'phone',
    maskedDestination: string,
  ) {
    const now = Date.now();
    const csrfToken = this.crypto.generateCsrfToken();
    const { rawToken } = this.crypto.generateOpaqueToken(32);
    this.cookies.setCustomerChallengeCookie(res, {
      bindingToken: rawToken,
      csrfToken,
    });
    return {
      status: 'verification_required' as const,
      challenge: {
        purpose,
        channel,
        maskedDestination,
        expiresAt: new Date(now + CHALLENGE_TTL_MS).toISOString(),
        resendAt: new Date(now + CHALLENGE_RESEND_COOLDOWN_MS).toISOString(),
      },
      csrfToken,
    };
  }

  async login(dto: CustomerLoginRequestDto, req: Request & RequestWithCorrelation, res: Response) {
    const ip = this.rateLimiter.extractClientIp(req);
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.customerLoginIp, ip);

    const parsed = parseNormalizedIdentifier(dto.identifier);
    if (!parsed) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid email address or Tanzanian mobile number.',
      });
    }

    await this.rateLimiter.consumeOrThrow(
      AUTH_RATE_RULES.customerLoginIdentifier,
      parsed.normalized,
    );

    const customer = await this.prisma.customer.findUnique({
      where:
        parsed.kind === 'email'
          ? { normalizedEmail: parsed.normalized }
          : { normalizedPhone: parsed.normalized },
      include: { credential: true },
    });

    if (!customer || !customer.credential) {
      await this.crypto.verifyAgainstDummyPassword(dto.password);
      await this.audit.record({
        eventType: 'customer.login.failed',
        category: 'security',
        actorType: 'anonymous',
        targetType: 'customer',
        targetLabel: this.challenges.maskDestination(parsed.kind, parsed.normalized),
        description: 'Customer login failed (unknown identifier).',
        outcome: 'failed',
        requestId: req.correlationId ?? null,
        ipAddress: ip,
      });
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email/phone or password.',
      });
    }

    const now = new Date();
    if (
      customer.credential.lockedUntil &&
      customer.credential.lockedUntil.getTime() > now.getTime()
    ) {
      throw new ApplicationException({
        status: HttpStatus.TOO_MANY_REQUESTS,
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many unsuccessful login attempts. Please wait a few minutes and try again.',
        details: [{ field: 'retryAt', message: customer.credential.lockedUntil.toISOString() }],
      });
    }

    const validPassword = await this.crypto.verifyPassword(
      customer.credential.passwordHash,
      dto.password,
    );
    if (!validPassword) {
      const nextCount = customer.credential.failedLoginCount + 1;
      const lockedUntil =
        nextCount >= CUSTOMER_LOCKOUT_THRESHOLD
          ? new Date(now.getTime() + CUSTOMER_LOCKOUT_MS)
          : null;
      await this.prisma.customerCredential.update({
        where: { id: customer.credential.id },
        data: {
          failedLoginCount: lockedUntil ? 0 : nextCount,
          lockedUntil,
        },
      });
      await this.audit.record({
        eventType: 'customer.login.failed',
        category: 'security',
        actorType: 'customer',
        actorCustomerId: customer.id,
        actorLabel: `${customer.firstName} ${customer.lastName}`.trim(),
        targetType: 'customer',
        targetId: customer.id,
        description: 'Customer login failed due to invalid password.',
        outcome: 'failed',
        requestId: req.correlationId ?? null,
        ipAddress: ip,
      });
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email/phone or password.',
      });
    }

    // Upgrade Argon2id hash transparently if parameters changed
    const maybeUpgradedHash = this.crypto.needsPasswordRehash(customer.credential.passwordHash)
      ? await this.crypto.hashPassword(dto.password)
      : undefined;

    await this.prisma.customerCredential.update({
      where: { id: customer.credential.id },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        ...(maybeUpgradedHash ? { passwordHash: maybeUpgradedHash, passwordUpdatedAt: now } : {}),
      },
    });

    if (customer.status === 'suspended' || customer.status === 'disabled') {
      await this.audit.record({
        eventType: 'customer.login.denied_status',
        category: 'security',
        actorType: 'customer',
        actorCustomerId: customer.id,
        actorLabel: `${customer.firstName} ${customer.lastName}`.trim(),
        targetType: 'customer',
        targetId: customer.id,
        description: `Rejected customer login because account status is "${customer.status}".`,
        outcome: 'denied',
        requestId: req.correlationId ?? null,
        ipAddress: ip,
      });
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'CUSTOMER_ACCOUNT_SUSPENDED',
        message:
          'Your account is currently suspended or disabled. Please contact JerseyTZ support.',
      });
    }

    if (customer.status === 'pending_verification') {
      const verifyDest = customer.normalizedEmail ?? customer.normalizedPhone!;
      const verifyChan = customer.normalizedEmail ? 'email' : 'phone';
      const issued = await this.challenges.issueChallenge({
        customerId: customer.id,
        purpose: 'registration',
        channel: verifyChan,
        destination: verifyDest,
        requestId: req.correlationId,
      });
      await this.challenges.dispatchChallengeNotification({
        channel: verifyChan,
        purpose: 'registration',
        destination: verifyDest,
        code: issued.rawOtpCode,
        requestId: req.correlationId,
      });
      const csrfToken = this.crypto.generateCsrfToken();
      this.cookies.setCustomerChallengeCookie(res, {
        bindingToken: issued.rawBindingToken,
        csrfToken,
      });
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'VERIFICATION_REQUIRED',
        message: 'Verify your contact details to finish activating your account.',
        details: [{ field: 'maskedDestination', message: issued.maskedDestination }],
      });
    }

    const createdSession = await this.prisma.executeTransaction(async tx => {
      const updatedCustomer = await tx.customer.update({
        where: { id: customer.id },
        data: { lastLoginAt: now },
      });
      const sessionBundle = await this.sessions.createSession(customer.id, req, tx);
      await this.audit.record(
        {
          eventType: 'customer.login.succeeded',
          category: 'security',
          actorType: 'customer',
          actorCustomerId: customer.id,
          actorLabel: `${customer.firstName} ${customer.lastName}`.trim(),
          targetType: 'customer_session',
          targetId: sessionBundle.session.id,
          description: 'Customer signed in successfully.',
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: ip,
        },
        tx,
      );
      return { updatedCustomer, ...sessionBundle };
    });

    const effectiveExpiresAt =
      createdSession.session.idleExpiresAt.getTime() <
      createdSession.session.absoluteExpiresAt.getTime()
        ? createdSession.session.idleExpiresAt
        : createdSession.session.absoluteExpiresAt;

    this.cookies.setCustomerSessionCookies(res, {
      rawToken: createdSession.rawToken,
      csrfToken: createdSession.csrfToken,
      expiresAt: effectiveExpiresAt,
    });

    return {
      customer: this.projectCustomer(createdSession.updatedCustomer),
      expiresAt: effectiveExpiresAt.toISOString(),
      csrfToken: createdSession.csrfToken,
    };
  }

  async readCurrentChallenge(req: Request): Promise<VerificationChallengeSummaryDto | null> {
    const rawBinding = this.cookies.readCookie(req, COOKIE_NAMES.customerChallenge);
    const active = await this.challenges.readActiveChallengeByBindingToken(rawBinding);
    if (!active) return null;
    const mappedPurpose =
      active.purpose === 'password_recovery'
        ? 'recovery'
        : active.purpose === 'registration'
          ? 'registration'
          : active.channel === 'phone'
            ? 'phone'
            : 'email';
    return {
      purpose: mappedPurpose,
      channel: active.channel,
      maskedDestination: active.maskedDestination,
      expiresAt: active.expiresAt.toISOString(),
      resendAt: active.resendAvailableAt.toISOString(),
    };
  }

  async requestChannelVerification(
    channel: 'email' | 'phone',
    destinationOverride: string | undefined,
    req: Request & RequestWithCorrelation,
    res: Response,
  ) {
    const ip = this.rateLimiter.extractClientIp(req);
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.customerVerifyIp, ip);

    const activeSession = await this.sessions.validateRequestSession(req);
    if (activeSession) {
      const rawDest =
        destinationOverride?.trim() ||
        (channel === 'email'
          ? activeSession.customer.normalizedEmail
          : activeSession.customer.normalizedPhone) ||
        '';
      const normalized =
        channel === 'email' ? normalizeEmailAddress(rawDest) : normalizeMobileMoneyPhone(rawDest);

      if (!normalized) {
        throw new ApplicationException({
          status: HttpStatus.BAD_REQUEST,
          code: 'VALIDATION_ERROR',
          message: `Enter a valid ${channel === 'email' ? 'email address' : 'Tanzanian mobile number'}.`,
        });
      }

      const currentValue =
        channel === 'email'
          ? activeSession.customer.normalizedEmail
          : activeSession.customer.normalizedPhone;
      const isChange = normalized !== currentValue;

      if (isChange) {
        const conflict = await this.prisma.customer.findUnique({
          where:
            channel === 'email' ? { normalizedEmail: normalized } : { normalizedPhone: normalized },
        });
        if (conflict && conflict.id !== activeSession.customer.id) {
          throw new ApplicationException({
            status: HttpStatus.CONFLICT,
            code: 'CONTACT_ALREADY_IN_USE',
            message: 'That contact address is already linked to another account.',
          });
        }
      }

      const purpose = isChange
        ? 'contact_change'
        : channel === 'email'
          ? 'email_verification'
          : 'phone_verification';

      const issued = await this.challenges.issueChallenge({
        customerId: activeSession.customer.id,
        purpose,
        channel,
        destination: normalized,
        requestId: req.correlationId,
      });

      await this.challenges.dispatchChallengeNotification({
        channel,
        purpose,
        destination: normalized,
        code: issued.rawOtpCode,
        requestId: req.correlationId,
      });

      this.cookies.setCustomerChallengeCookie(res, {
        bindingToken: issued.rawBindingToken,
        csrfToken: activeSession.session.csrfSecret,
      });

      return {
        status: 'verification_required' as const,
        challenge: {
          purpose: channel,
          channel,
          maskedDestination: issued.maskedDestination,
          expiresAt: issued.expiresAt.toISOString(),
          resendAt: issued.resendAvailableAt.toISOString(),
        },
        csrfToken: activeSession.session.csrfSecret,
      };
    }

    // Resend against an active pre-session challenge cookie
    return this.resendActiveChallenge(req, res, channel);
  }

  async resendActiveChallenge(
    req: Request & RequestWithCorrelation,
    res: Response,
    expectedChannel?: 'email' | 'phone',
  ) {
    const ip = this.rateLimiter.extractClientIp(req);
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.customerVerifyIp, ip);
    this.cookies.assertDoubleSubmitCsrfValid(req, COOKIE_NAMES.customerCsrf);

    const rawBinding = this.cookies.readCookie(req, COOKIE_NAMES.customerChallenge);
    const active = await this.challenges.readActiveChallengeByBindingToken(rawBinding);
    if (!active || (expectedChannel && active.channel !== expectedChannel)) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'CHALLENGE_NOT_FOUND',
        message: 'No active verification request found. Start again.',
      });
    }

    if (active.resendAvailableAt.getTime() > Date.now()) {
      throw new ApplicationException({
        status: HttpStatus.TOO_MANY_REQUESTS,
        code: 'RESEND_COOLDOWN_ACTIVE',
        message: 'Please wait before requesting another verification code.',
        details: [{ field: 'retryAt', message: active.resendAvailableAt.toISOString() }],
      });
    }

    const issued = await this.challenges.issueChallenge({
      customerId: active.customerId,
      purpose: active.purpose,
      channel: active.channel,
      destination: active.destination,
      requestId: req.correlationId,
    });

    await this.challenges.dispatchChallengeNotification({
      channel: active.channel,
      purpose: active.purpose,
      destination: active.destination,
      code: issued.rawOtpCode,
      requestId: req.correlationId,
    });

    const csrfToken =
      this.cookies.readCookie(req, COOKIE_NAMES.customerCsrf) ?? this.crypto.generateCsrfToken();
    this.cookies.setCustomerChallengeCookie(res, {
      bindingToken: issued.rawBindingToken,
      csrfToken,
    });

    return {
      status: 'verification_required' as const,
      challenge: {
        purpose:
          active.purpose === 'password_recovery'
            ? ('recovery' as const)
            : active.purpose === 'registration'
              ? ('registration' as const)
              : active.channel,
        channel: active.channel,
        maskedDestination: issued.maskedDestination,
        expiresAt: issued.expiresAt.toISOString(),
        resendAt: issued.resendAvailableAt.toISOString(),
      },
      csrfToken,
    };
  }

  async confirmChallenge(
    code: string,
    req: Request & RequestWithCorrelation,
    res: Response,
    expectedChannel?: 'email' | 'phone',
  ) {
    const ip = this.rateLimiter.extractClientIp(req);
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.customerVerifyIp, ip);
    this.cookies.assertDoubleSubmitCsrfValid(req, COOKIE_NAMES.customerCsrf);

    const rawBinding = this.cookies.readCookie(req, COOKIE_NAMES.customerChallenge);
    if (!rawBinding) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'CHALLENGE_NOT_FOUND',
        message: 'Verification session expired or missing.',
      });
    }

    const consumed = await this.challenges.verifyAndConsumeByBindingToken({
      rawBindingToken: rawBinding,
      submittedCode: code,
      expectedChannel,
    });

    this.cookies.clearCustomerChallengeCookie(res);
    const now = new Date();

    if (consumed.purpose === 'password_recovery') {
      const resetGrant = await this.challenges.issuePasswordResetToken(
        consumed.customerId,
        consumed.channel,
      );
      const csrfToken = this.crypto.generateCsrfToken();
      this.cookies.setCustomerRecoveryCookie(res, {
        resetToken: resetGrant.rawResetToken,
        csrfToken,
      });

      await this.audit.record({
        eventType: 'customer.recovery.challenge_verified',
        category: 'security',
        actorType: 'customer',
        actorCustomerId: consumed.customerId,
        targetType: 'customer',
        targetId: consumed.customerId,
        description: `Verified ${consumed.channel} OTP for password recovery.`,
        outcome: 'success',
        requestId: req.correlationId ?? null,
        ipAddress: ip,
      });

      return {
        outcome: 'recovery_verified' as const,
        expiresAt: resetGrant.expiresAt.toISOString(),
        csrfToken,
      };
    }

    if (consumed.purpose === 'registration') {
      const activated = await this.prisma.executeTransaction(async tx => {
        const updatedCustomer = await tx.customer.update({
          where: { id: consumed.customerId },
          data: {
            status:
              consumed.customer.status === 'pending_verification'
                ? 'active'
                : consumed.customer.status,
            ...(consumed.channel === 'email' ? { emailVerifiedAt: now } : { phoneVerifiedAt: now }),
            lastLoginAt: now,
          },
        });
        const sessionBundle = await this.sessions.createSession(updatedCustomer.id, req, tx);
        await this.audit.record(
          {
            eventType: 'customer.contact.verified',
            category: 'security',
            actorType: 'customer',
            actorCustomerId: updatedCustomer.id,
            actorLabel: `${updatedCustomer.firstName} ${updatedCustomer.lastName}`.trim(),
            targetType: 'customer',
            targetId: updatedCustomer.id,
            description: `Verified ${consumed.channel} and activated customer account.`,
            outcome: 'success',
            requestId: req.correlationId ?? null,
            ipAddress: ip,
          },
          tx,
        );
        return { updatedCustomer, ...sessionBundle };
      });

      const effectiveExpiresAt =
        activated.session.idleExpiresAt.getTime() < activated.session.absoluteExpiresAt.getTime()
          ? activated.session.idleExpiresAt
          : activated.session.absoluteExpiresAt;

      this.cookies.setCustomerSessionCookies(res, {
        rawToken: activated.rawToken,
        csrfToken: activated.csrfToken,
        expiresAt: effectiveExpiresAt,
      });

      return {
        outcome: 'authenticated' as const,
        session: {
          customer: this.projectCustomer(activated.updatedCustomer),
          expiresAt: effectiveExpiresAt.toISOString(),
          csrfToken: activated.csrfToken,
        },
        csrfToken: activated.csrfToken,
      };
    }

    // Contact verification or contact change for an existing customer
    const updatedCustomer = await this.prisma.customer.update({
      where: { id: consumed.customerId },
      data:
        consumed.channel === 'email'
          ? { normalizedEmail: consumed.destination, emailVerifiedAt: now }
          : { normalizedPhone: consumed.destination, phoneVerifiedAt: now },
    });

    await this.audit.record({
      eventType:
        consumed.purpose === 'contact_change'
          ? 'customer.contact.changed'
          : 'customer.contact.verified',
      category: 'security',
      actorType: 'customer',
      actorCustomerId: updatedCustomer.id,
      actorLabel: `${updatedCustomer.firstName} ${updatedCustomer.lastName}`.trim(),
      targetType: 'customer',
      targetId: updatedCustomer.id,
      description: `Confirmed ${consumed.channel} verification (${consumed.purpose}).`,
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: ip,
    });

    const csrfToken =
      this.cookies.readCookie(req, COOKIE_NAMES.customerCsrf) ?? this.crypto.generateCsrfToken();
    return {
      outcome: 'contact_verified' as const,
      csrfToken,
    };
  }

  async requestPasswordRecovery(
    dto: CustomerPasswordForgotDto,
    req: Request & RequestWithCorrelation,
    res: Response,
  ) {
    const ip = this.rateLimiter.extractClientIp(req);
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.customerRecoveryIp, ip);

    const parsed = parseNormalizedIdentifier(dto.identifier);
    if (!parsed) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid email address or Tanzanian mobile number.',
      });
    }

    await this.rateLimiter.consumeOrThrow(
      AUTH_RATE_RULES.customerRecoveryIdentifier,
      parsed.normalized,
    );

    const maskedDestination = this.challenges.maskDestination(parsed.kind, parsed.normalized);
    const customer = await this.prisma.customer.findUnique({
      where:
        parsed.kind === 'email'
          ? { normalizedEmail: parsed.normalized }
          : { normalizedPhone: parsed.normalized },
    });

    // Enforce verified contact channel requirement & active status without revealing account state
    const channelIsVerified =
      customer &&
      customer.status === 'active' &&
      (parsed.kind === 'email'
        ? Boolean(customer.emailVerifiedAt)
        : Boolean(customer.phoneVerifiedAt));

    if (!customer || !channelIsVerified) {
      await this.audit.record({
        eventType: 'customer.password.recovery_ignored',
        category: 'security',
        actorType: 'anonymous',
        actorCustomerId: customer?.id ?? null,
        targetType: 'customer',
        targetLabel: maskedDestination,
        description: 'Ignored password recovery request for nonexistent or unverified contact.',
        outcome: 'denied',
        requestId: req.correlationId ?? null,
        ipAddress: ip,
      });

      return this.buildSyntheticChallengeResponse(res, 'recovery', parsed.kind, maskedDestination);
    }

    const issued = await this.challenges.issueChallenge({
      customerId: customer.id,
      purpose: 'password_recovery',
      channel: parsed.kind,
      destination: parsed.normalized,
      requestId: req.correlationId,
    });

    await this.challenges.dispatchChallengeNotification({
      channel: parsed.kind,
      purpose: 'password_recovery',
      destination: parsed.normalized,
      code: issued.rawOtpCode,
      requestId: req.correlationId,
    });

    await this.audit.record({
      eventType: 'customer.password.recovery_requested',
      category: 'security',
      actorType: 'customer',
      actorCustomerId: customer.id,
      actorLabel: `${customer.firstName} ${customer.lastName}`.trim(),
      targetType: 'customer',
      targetId: customer.id,
      description: `Issued password recovery challenge via verified ${parsed.kind}.`,
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: ip,
    });

    const csrfToken = this.crypto.generateCsrfToken();
    this.cookies.setCustomerChallengeCookie(res, {
      bindingToken: issued.rawBindingToken,
      csrfToken,
    });

    return {
      status: 'verification_required' as const,
      challenge: {
        purpose: 'recovery' as const,
        channel: parsed.kind,
        maskedDestination: issued.maskedDestination,
        expiresAt: issued.expiresAt.toISOString(),
        resendAt: issued.resendAvailableAt.toISOString(),
      },
      csrfToken,
    };
  }

  async readRecoverySession(req: Request, queryToken?: string) {
    const rawToken =
      queryToken?.trim() || this.cookies.readCookie(req, COOKIE_NAMES.customerRecovery);
    return this.challenges.readPasswordResetStatus(rawToken);
  }

  async resetPassword(
    dto: CustomerPasswordResetDto,
    req: Request & RequestWithCorrelation,
    res: Response,
  ): Promise<void> {
    const ip = this.rateLimiter.extractClientIp(req);
    await this.rateLimiter.consumeOrThrow(AUTH_RATE_RULES.customerRecoveryIp, ip);

    const cookieResetToken = this.cookies.readCookie(req, COOKIE_NAMES.customerRecovery);
    if (cookieResetToken && !dto.resetToken) {
      this.cookies.assertDoubleSubmitCsrfValid(req, COOKIE_NAMES.customerCsrf);
    }

    const rawResetToken = dto.resetToken?.trim() || cookieResetToken;
    if (!rawResetToken) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'RECOVERY_TOKEN_INVALID',
        message: 'Recovery session is missing or invalid.',
      });
    }

    const pwValidation = validatePasswordStrength(dto.password);
    if (!pwValidation.valid) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'PASSWORD_POLICY_VIOLATION',
        message: pwValidation.message,
      });
    }

    const tokenDigest = this.crypto.sha256Hex(rawResetToken);
    const tokenRecord = await this.prisma.customerPasswordResetToken.findUnique({
      where: { tokenDigest },
    });

    if (!tokenRecord || tokenRecord.consumedAt !== null || tokenRecord.invalidatedAt !== null) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'RECOVERY_TOKEN_INVALID',
        message: 'Recovery link or session is invalid or has already been used.',
      });
    }

    const now = new Date();
    if (tokenRecord.expiresAt.getTime() <= now.getTime()) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'RECOVERY_TOKEN_EXPIRED',
        message: 'Recovery session has expired. Start a new recovery request.',
      });
    }

    const newPasswordHash = await this.crypto.hashPassword(dto.password);

    await this.prisma.executeTransaction(async tx => {
      const consumed = await tx.customerPasswordResetToken.updateMany({
        where: {
          id: tokenRecord.id,
          consumedAt: null,
          invalidatedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });

      if (consumed.count !== 1) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'RECOVERY_TOKEN_REPLAYED',
          message: 'Recovery token has already been consumed.',
        });
      }

      await tx.customerCredential.upsert({
        where: { customerId: tokenRecord.customerId },
        update: {
          passwordHash: newPasswordHash,
          algorithm: 'argon2id',
          failedLoginCount: 0,
          lockedUntil: null,
          passwordUpdatedAt: now,
        },
        create: {
          customerId: tokenRecord.customerId,
          passwordHash: newPasswordHash,
          algorithm: 'argon2id',
          passwordUpdatedAt: now,
        },
      });

      // Revoke ALL active customer sessions across devices after password reset
      await this.sessions.revokeAllCustomerSessions(
        tokenRecord.customerId,
        'password_reset',
        undefined,
        tx,
      );

      await this.audit.record(
        {
          eventType: 'customer.password.reset',
          category: 'security',
          actorType: 'customer',
          actorCustomerId: tokenRecord.customerId,
          targetType: 'customer',
          targetId: tokenRecord.customerId,
          description: 'Customer reset password and revoked all existing sessions.',
          outcome: 'success',
          requestId: req.correlationId ?? null,
          ipAddress: ip,
        },
        tx,
      );
    });

    // Deliberately clear cookies without auto-authenticating (customer signs in explicitly)
    this.cookies.clearCustomerSessionCookies(res);
  }

  async changePassword(
    ctx: ActiveCustomerContext,
    dto: CustomerPasswordChangeDto,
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

    const pwValidation = validatePasswordStrength(dto.newPassword);
    if (!pwValidation.valid) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'PASSWORD_POLICY_VIOLATION',
        message: pwValidation.message,
      });
    }

    const cred = await this.prisma.customerCredential.findUnique({
      where: { customerId: ctx.customer.id },
    });
    if (!cred) {
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'INVALID_CREDENTIALS',
        message: 'Current password is incorrect.',
      });
    }

    const validCurrent = await this.crypto.verifyPassword(cred.passwordHash, dto.currentPassword);
    if (!validCurrent) {
      await this.audit.record({
        eventType: 'customer.password.change_failed',
        category: 'security',
        actorType: 'customer',
        actorCustomerId: ctx.customer.id,
        actorLabel: `${ctx.customer.firstName} ${ctx.customer.lastName}`.trim(),
        targetType: 'customer',
        targetId: ctx.customer.id,
        description: 'Rejected password change due to incorrect current password.',
        outcome: 'failed',
        requestId: req.correlationId ?? null,
        ipAddress: req.ip ?? null,
      });
      throw new ApplicationException({
        status: HttpStatus.UNAUTHORIZED,
        code: 'INVALID_CREDENTIALS',
        message: 'Current password is incorrect.',
      });
    }

    const nextHash = await this.crypto.hashPassword(dto.newPassword);
    const rotated = await this.prisma.executeTransaction(async tx => {
      await tx.customerCredential.update({
        where: { id: cred.id },
        data: {
          passwordHash: nextHash,
          passwordUpdatedAt: new Date(),
        },
      });
      // Revoke all customer sessions (including current) and issue a fresh rotated session
      await this.sessions.revokeAllCustomerSessions(
        ctx.customer.id,
        'password_changed',
        undefined,
        tx,
      );
      const nextSession = await this.sessions.createSession(ctx.customer.id, req, tx);
      await this.audit.record(
        {
          eventType: 'customer.password.changed',
          category: 'security',
          actorType: 'customer',
          actorCustomerId: ctx.customer.id,
          actorLabel: `${ctx.customer.firstName} ${ctx.customer.lastName}`.trim(),
          targetType: 'customer',
          targetId: ctx.customer.id,
          description: 'Customer changed password and rotated active session.',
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

    this.cookies.setCustomerSessionCookies(res, {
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
