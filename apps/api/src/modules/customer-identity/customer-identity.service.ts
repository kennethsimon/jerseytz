import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  isCustomerResourceOwner,
  normalizeEmailAddress,
  normalizeMobileMoneyPhone,
  normalizeTanzaniaPhone,
  sanitizePlainText,
  validateDeliveryAddress,
} from '@jerseytz/domain';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CustomerAuthService } from '../customer-auth/customer-auth.service.js';
import { SecurityAuditService } from '../security-audit/security-audit.service.js';
import { CookieCsrfService } from '../sessions/cookie-csrf.service.js';
import { IdentityCryptoService } from '../sessions/crypto.service.js';
import {
  type ActiveCustomerContext,
  CustomerSessionService,
} from '../sessions/customer-session.service.js';
import { VerificationChallengeService } from '../verification/verification.service.js';
import type {
  CustomerAddressInputDto,
  UpdateCustomerPreferencesDto,
  UpdateCustomerProfileDto,
} from './customer-identity.dto.js';

@Injectable()
export class CustomerIdentityService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CustomerAuthService) private readonly customerAuth: CustomerAuthService,
    @Inject(CustomerSessionService) private readonly sessions: CustomerSessionService,
    @Inject(IdentityCryptoService) private readonly crypto: IdentityCryptoService,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(VerificationChallengeService)
    private readonly challenges: VerificationChallengeService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
  ) {}

  private parsePreferences(raw: unknown) {
    const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    return {
      releases: Boolean(obj.releases),
      offers: Boolean(obj.offers),
      collections: Boolean(obj.collections),
      news: Boolean(obj.news),
    };
  }

  async readOverview(ctx: ActiveCustomerContext) {
    const [addresses, sessions] = await Promise.all([
      this.listAddresses(ctx.customer.id),
      this.sessions.listActiveSessions(ctx.customer.id, ctx.session.id),
    ]);

    return {
      customer: this.customerAuth.projectCustomer(ctx.customer),
      addresses,
      preferences: this.parsePreferences(ctx.customer.marketingPreferences),
      sessions,
    };
  }

  async updateProfile(
    ctx: ActiveCustomerContext,
    dto: UpdateCustomerProfileDto,
    req: Request & RequestWithCorrelation,
    res: Response,
  ) {
    const firstName = sanitizePlainText(dto.firstName, 80);
    const lastName = sanitizePlainText(dto.lastName, 80);
    if (!firstName || !lastName) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'First name and last name are required.',
      });
    }

    const nextEmail =
      dto.email !== undefined
        ? normalizeEmailAddress(dto.email)
        : (ctx.customer.normalizedEmail ?? undefined);
    const nextPhone =
      dto.phone !== undefined
        ? normalizeMobileMoneyPhone(dto.phone)
        : (ctx.customer.normalizedPhone ?? undefined);

    if (dto.email !== undefined && !nextEmail) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid email address.',
      });
    }
    if (dto.phone !== undefined && !nextPhone) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid Tanzanian mobile number.',
      });
    }

    const emailChanged = Boolean(nextEmail && nextEmail !== ctx.customer.normalizedEmail);
    const phoneChanged = Boolean(nextPhone && nextPhone !== ctx.customer.normalizedPhone);

    // Changing contact details requires password reauthentication and verification before replacing!
    if (emailChanged || phoneChanged) {
      if (!dto.currentPassword) {
        throw new ApplicationException({
          status: HttpStatus.FORBIDDEN,
          code: 'REAUTHENTICATION_REQUIRED',
          message: 'Enter your current password to change your email address or mobile number.',
        });
      }
      const cred = await this.prisma.customerCredential.findUnique({
        where: { customerId: ctx.customer.id },
      });
      if (!cred || !(await this.crypto.verifyPassword(cred.passwordHash, dto.currentPassword))) {
        throw new ApplicationException({
          status: HttpStatus.UNAUTHORIZED,
          code: 'INVALID_CREDENTIALS',
          message: 'Current password is incorrect.',
        });
      }

      const targetChannel: 'email' | 'phone' = emailChanged ? 'email' : 'phone';
      const targetDest = emailChanged ? nextEmail! : nextPhone!;
      const conflict = await this.prisma.customer.findUnique({
        where:
          targetChannel === 'email'
            ? { normalizedEmail: targetDest }
            : { normalizedPhone: targetDest },
      });
      if (conflict && conflict.id !== ctx.customer.id) {
        throw new ApplicationException({
          status: HttpStatus.CONFLICT,
          code: 'CONTACT_ALREADY_IN_USE',
          message: 'That contact address is already linked to another account.',
        });
      }

      const updatedNameOnly = await this.prisma.customer.update({
        where: { id: ctx.customer.id },
        data: { firstName, lastName },
      });

      const issued = await this.challenges.issueChallenge({
        customerId: ctx.customer.id,
        purpose: 'contact_change',
        channel: targetChannel,
        destination: targetDest,
        requestId: req.correlationId,
      });

      await this.challenges.dispatchChallengeNotification({
        channel: targetChannel,
        purpose: 'contact_change',
        destination: targetDest,
        code: issued.rawOtpCode,
        requestId: req.correlationId,
      });

      this.cookies.setCustomerChallengeCookie(res, {
        bindingToken: issued.rawBindingToken,
        csrfToken: ctx.session.csrfSecret,
      });

      await this.audit.record({
        eventType: 'customer.contact.change_requested',
        category: 'security',
        actorType: 'customer',
        actorCustomerId: ctx.customer.id,
        actorLabel: `${firstName} ${lastName}`.trim(),
        targetType: 'customer',
        targetId: ctx.customer.id,
        description: `Initiated verified ${targetChannel} change challenge.`,
        outcome: 'success',
        requestId: req.correlationId ?? null,
        ipAddress: req.ip ?? null,
      });

      return {
        customer: this.customerAuth.projectCustomer(updatedNameOnly),
        pendingVerification: {
          purpose: targetChannel,
          channel: targetChannel,
          maskedDestination: issued.maskedDestination,
          expiresAt: issued.expiresAt.toISOString(),
          resendAt: issued.resendAvailableAt.toISOString(),
        },
      };
    }

    const updated = await this.prisma.customer.update({
      where: { id: ctx.customer.id },
      data: { firstName, lastName },
    });

    await this.audit.record({
      eventType: 'customer.profile.updated',
      category: 'security',
      actorType: 'customer',
      actorCustomerId: ctx.customer.id,
      actorLabel: `${firstName} ${lastName}`.trim(),
      targetType: 'customer',
      targetId: ctx.customer.id,
      description: 'Customer updated personal profile name.',
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
    });

    return {
      customer: this.customerAuth.projectCustomer(updated),
    };
  }

  async updatePreferences(
    ctx: ActiveCustomerContext,
    dto: UpdateCustomerPreferencesDto,
    req: Request & RequestWithCorrelation,
  ) {
    const anyOptIn = dto.releases || dto.offers || dto.collections || dto.news;
    await this.prisma.customer.update({
      where: { id: ctx.customer.id },
      data: {
        marketingConsent: anyOptIn,
        marketingPreferences: {
          releases: dto.releases,
          offers: dto.offers,
          collections: dto.collections,
          news: dto.news,
        },
      },
    });

    await this.audit.record({
      eventType: 'customer.preferences.updated',
      category: 'security',
      actorType: 'customer',
      actorCustomerId: ctx.customer.id,
      actorLabel: `${ctx.customer.firstName} ${ctx.customer.lastName}`.trim(),
      targetType: 'customer',
      targetId: ctx.customer.id,
      description: 'Customer updated marketing preferences.',
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
      metadata: { marketingConsent: anyOptIn },
    });

    return dto;
  }

  async listAddresses(customerId: string) {
    const rows = await this.prisma.customerAddressRecord.findMany({
      where: { customerId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    return rows.map(row => ({
      id: row.id,
      label: row.label,
      recipient: row.recipient,
      phone: row.phone,
      region: row.region,
      district: row.district,
      ward: row.ward,
      street: row.street,
      building: row.building,
      landmark: row.landmark,
      instructions: row.instructions,
      isDefault: row.isDefault,
    }));
  }

  private validateAddressDto(dto: CustomerAddressInputDto) {
    const phone = normalizeTanzaniaPhone(dto.phone);
    if (!phone) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid Tanzanian phone number.',
      });
    }
    const addrIssues = validateDeliveryAddress({
      region: dto.region,
      district: dto.district,
      ward: dto.ward ?? '',
      street: dto.street,
      building: dto.building ?? '',
      landmark: dto.landmark ?? '',
      instructions: dto.instructions ?? '',
    });
    const firstIssue = Object.values(addrIssues).find(Boolean);
    if (firstIssue) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: firstIssue,
      });
    }
    return {
      label: sanitizePlainText(dto.label, 80),
      recipient: sanitizePlainText(dto.recipient, 120),
      phone,
      region: dto.region.trim(),
      district: dto.district.trim(),
      ward: (dto.ward ?? '').trim(),
      street: sanitizePlainText(dto.street, 200),
      building: sanitizePlainText(dto.building ?? '', 160),
      landmark: sanitizePlainText(dto.landmark ?? '', 160),
      instructions: sanitizePlainText(dto.instructions ?? '', 400),
    };
  }

  async createAddress(ctx: ActiveCustomerContext, dto: CustomerAddressInputDto) {
    const clean = this.validateAddressDto(dto);
    const created = await this.prisma.executeTransaction(async tx => {
      const existingCount = await tx.customerAddressRecord.count({
        where: { customerId: ctx.customer.id },
      });
      return tx.customerAddressRecord.create({
        data: {
          customerId: ctx.customer.id,
          ...clean,
          isDefault: existingCount === 0,
        },
      });
    });
    return {
      id: created.id,
      label: created.label,
      recipient: created.recipient,
      phone: created.phone,
      region: created.region,
      district: created.district,
      ward: created.ward,
      street: created.street,
      building: created.building,
      landmark: created.landmark,
      instructions: created.instructions,
      isDefault: created.isDefault,
    };
  }

  async updateAddress(ctx: ActiveCustomerContext, addressId: string, dto: CustomerAddressInputDto) {
    const existing = await this.prisma.customerAddressRecord.findUnique({
      where: { id: addressId },
    });
    if (!existing || !isCustomerResourceOwner(ctx.customer.id, existing.customerId)) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'ADDRESS_NOT_FOUND',
        message: 'Saved address not found.',
      });
    }
    const clean = this.validateAddressDto(dto);
    const updated = await this.prisma.customerAddressRecord.update({
      where: { id: existing.id },
      data: clean,
    });
    return {
      id: updated.id,
      label: updated.label,
      recipient: updated.recipient,
      phone: updated.phone,
      region: updated.region,
      district: updated.district,
      ward: updated.ward,
      street: updated.street,
      building: updated.building,
      landmark: updated.landmark,
      instructions: updated.instructions,
      isDefault: updated.isDefault,
    };
  }

  async deleteAddress(ctx: ActiveCustomerContext, addressId: string): Promise<void> {
    const existing = await this.prisma.customerAddressRecord.findUnique({
      where: { id: addressId },
    });
    if (!existing || !isCustomerResourceOwner(ctx.customer.id, existing.customerId)) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'ADDRESS_NOT_FOUND',
        message: 'Saved address not found.',
      });
    }

    await this.prisma.executeTransaction(async tx => {
      await tx.customerAddressRecord.delete({ where: { id: existing.id } });
      if (existing.isDefault) {
        const nextFirst = await tx.customerAddressRecord.findFirst({
          where: { customerId: ctx.customer.id },
          orderBy: { createdAt: 'asc' },
        });
        if (nextFirst) {
          await tx.customerAddressRecord.update({
            where: { id: nextFirst.id },
            data: { isDefault: true },
          });
        }
      }
    });
  }

  async setDefaultAddress(ctx: ActiveCustomerContext, addressId: string): Promise<void> {
    const existing = await this.prisma.customerAddressRecord.findUnique({
      where: { id: addressId },
    });
    if (!existing || !isCustomerResourceOwner(ctx.customer.id, existing.customerId)) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'ADDRESS_NOT_FOUND',
        message: 'Saved address not found.',
      });
    }

    await this.prisma.executeTransaction(async tx => {
      await tx.customerAddressRecord.updateMany({
        where: { customerId: ctx.customer.id, isDefault: true },
        data: { isDefault: false },
      });
      await tx.customerAddressRecord.update({
        where: { id: existing.id },
        data: { isDefault: true },
      });
    });
  }

  async revokeOwnSession(
    ctx: ActiveCustomerContext,
    sessionId: string,
    req: Request & RequestWithCorrelation,
    res: Response,
  ): Promise<void> {
    const sessionRow = await this.prisma.customerSession.findUnique({
      where: { id: sessionId },
    });
    if (!sessionRow || !isCustomerResourceOwner(ctx.customer.id, sessionRow.customerId)) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'SESSION_NOT_FOUND',
        message: 'Session not found.',
      });
    }

    await this.sessions.revokeSessionById(
      sessionRow.id,
      'customer_session_revoked',
      ctx.customer.id,
    );
    if (sessionRow.id === ctx.session.id) {
      this.cookies.clearCustomerSessionCookies(res);
    }

    await this.audit.record({
      eventType: 'customer.session.revoked',
      category: 'security',
      actorType: 'customer',
      actorCustomerId: ctx.customer.id,
      actorLabel: `${ctx.customer.firstName} ${ctx.customer.lastName}`.trim(),
      targetType: 'customer_session',
      targetId: sessionRow.id,
      description: 'Customer revoked an active device session.',
      outcome: 'success',
      requestId: req.correlationId ?? null,
      ipAddress: req.ip ?? null,
    });
  }
}
