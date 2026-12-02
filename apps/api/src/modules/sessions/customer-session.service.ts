import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Customer, CustomerSession, Prisma } from '@prisma/client';
import type { Request } from 'express';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import { SECURITY_CONFIG_KEY, type SecurityRuntimeConfig } from '../../config/security.config.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { COOKIE_NAMES, CookieCsrfService, describeUserAgentDevice } from './cookie-csrf.service.js';
import { IdentityCryptoService } from './crypto.service.js';

export interface ActiveCustomerContext {
  session: CustomerSession;
  customer: Customer;
}

const ACTIVITY_SLIDE_THRESHOLD_MS = 60_000;

@Injectable()
export class CustomerSessionService {
  private readonly idleMinutes: number;
  private readonly absoluteHours: number;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(IdentityCryptoService) private readonly crypto: IdentityCryptoService,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(ConfigService) private readonly configService: ConfigService,
  ) {
    const security = this.configService.getOrThrow<SecurityRuntimeConfig>(SECURITY_CONFIG_KEY);
    this.idleMinutes = security.customerSessionIdleMinutes;
    this.absoluteHours = security.customerSessionAbsoluteHours;
  }

  async createSession(
    customerId: string,
    req: Request,
    tx?: Prisma.TransactionClient,
  ): Promise<{ session: CustomerSession; rawToken: string; csrfToken: string }> {
    const db = tx ?? this.prisma;
    const { rawToken, tokenDigest } = this.crypto.generateOpaqueToken(32);
    const csrfToken = this.crypto.generateCsrfToken();
    const now = new Date();
    const absoluteExpiresAt = new Date(now.getTime() + this.absoluteHours * 3_600_000);
    const idleCandidate = new Date(now.getTime() + this.idleMinutes * 60_000);
    const idleExpiresAt =
      idleCandidate.getTime() < absoluteExpiresAt.getTime() ? idleCandidate : absoluteExpiresAt;

    const userAgent = req.headers['user-agent']?.slice(0, 512) ?? null;
    const ipAddress = (req.ip || req.socket?.remoteAddress || null)?.slice(0, 64) ?? null;

    const session = await db.customerSession.create({
      data: {
        customerId,
        tokenDigest,
        csrfSecret: csrfToken,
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
  }

  async validateRequestSession(
    req: Request,
    options?: { enforceCsrfOnMutation?: boolean },
  ): Promise<ActiveCustomerContext | null> {
    const rawToken = this.cookies.readCookie(req, COOKIE_NAMES.customerSession);
    if (!rawToken) return null;

    const tokenDigest = this.crypto.sha256Hex(rawToken);
    const record = await this.prisma.customerSession.findUnique({
      where: { tokenDigest },
      include: { customer: true },
    });

    if (!record) return null;

    const now = new Date();
    if (
      record.revokedAt !== null ||
      record.idleExpiresAt.getTime() <= now.getTime() ||
      record.absoluteExpiresAt.getTime() <= now.getTime()
    ) {
      return null;
    }

    if (record.customer.status === 'suspended' || record.customer.status === 'disabled') {
      await this.revokeSessionById(record.id, `account_${record.customer.status}`);
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'CUSTOMER_ACCOUNT_SUSPENDED',
        message: 'This customer account is currently suspended or disabled.',
      });
    }

    if (options?.enforceCsrfOnMutation !== false) {
      this.cookies.assertSessionCsrfValid(req, record.csrfSecret);
    }

    // Slide idle expiration safely without excessive writes on burst concurrent requests
    if (now.getTime() - record.lastActivityAt.getTime() >= ACTIVITY_SLIDE_THRESHOLD_MS) {
      const nextIdleCandidate = new Date(now.getTime() + this.idleMinutes * 60_000);
      const nextIdle =
        nextIdleCandidate.getTime() < record.absoluteExpiresAt.getTime()
          ? nextIdleCandidate
          : record.absoluteExpiresAt;
      await this.prisma.customerSession
        .updateMany({
          where: { id: record.id, revokedAt: null },
          data: { lastActivityAt: now, idleExpiresAt: nextIdle },
        })
        .catch(() => undefined);
    }

    return { session: record, customer: record.customer };
  }

  async rotateSession(
    existingSessionId: string,
    customerId: string,
    req: Request,
    reason = 'rotated',
  ): Promise<{ session: CustomerSession; rawToken: string; csrfToken: string }> {
    return this.prisma.executeTransaction(async tx => {
      await tx.customerSession.updateMany({
        where: { id: existingSessionId, customerId, revokedAt: null },
        data: { revokedAt: new Date(), revocationReason: reason },
      });
      return this.createSession(customerId, req, tx);
    });
  }

  async revokeSessionById(
    sessionId: string,
    reason: string,
    customerIdScope?: string,
  ): Promise<number> {
    const res = await this.prisma.customerSession.updateMany({
      where: {
        id: sessionId,
        ...(customerIdScope ? { customerId: customerIdScope } : {}),
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revocationReason: reason,
      },
    });
    return res.count;
  }

  async revokeAllCustomerSessions(
    customerId: string,
    reason: string,
    excludeSessionId?: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const db = tx ?? this.prisma;
    const res = await db.customerSession.updateMany({
      where: {
        customerId,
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

  async listActiveSessions(customerId: string, currentSessionId: string) {
    const now = new Date();
    const rows = await this.prisma.customerSession.findMany({
      where: {
        customerId,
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
