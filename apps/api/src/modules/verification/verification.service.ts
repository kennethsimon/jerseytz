import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Prisma, VerificationChannel, VerificationPurpose } from '@prisma/client';
import { maskEmail, maskPhone } from '@jerseytz/domain';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { IdentityCryptoService } from '../sessions/crypto.service.js';
import { IdentityNotificationService } from './notification.service.js';

export const CHALLENGE_TTL_MS = 10 * 60_000; // 10 minutes
export const CHALLENGE_RESEND_COOLDOWN_MS = 60_000; // 60 seconds
export const CHALLENGE_MAX_ATTEMPTS = 5;
export const PASSWORD_RESET_TTL_MS = 15 * 60_000; // 15 minutes

@Injectable()
export class VerificationChallengeService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(IdentityCryptoService) private readonly crypto: IdentityCryptoService,
    @Inject(IdentityNotificationService)
    private readonly notifications: IdentityNotificationService,
  ) {}

  maskDestination(channel: VerificationChannel, destination: string): string {
    return channel === 'email'
      ? (maskEmail(destination) ?? '•••@•••')
      : (maskPhone(destination) ?? '+255 ••• •••');
  }

  async issueChallenge(
    params: {
      customerId: string;
      purpose: VerificationPurpose;
      channel: VerificationChannel;
      destination: string;
      requestId?: string;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<{
    challengeId: string;
    rawBindingToken: string;
    rawOtpCode: string;
    maskedDestination: string;
    expiresAt: Date;
    resendAvailableAt: Date;
  }> {
    const db = tx ?? this.prisma;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS);
    const resendAvailableAt = new Date(now.getTime() + CHALLENGE_RESEND_COOLDOWN_MS);
    const maskedDestination = this.maskDestination(params.channel, params.destination);

    // Invalidate prior unconsumed challenges of the same purpose & channel for this customer
    await db.customerVerificationChallenge.updateMany({
      where: {
        customerId: params.customerId,
        purpose: params.purpose,
        channel: params.channel,
        consumedAt: null,
        invalidatedAt: null,
      },
      data: { invalidatedAt: now },
    });

    const rawOtpCode = this.crypto.generateNumericOtp(6);
    const { rawToken: rawBindingToken, tokenDigest: bindingDigest } =
      this.crypto.generateOpaqueToken(32);
    const codeHmac = this.crypto.computeOtpHmac({
      purpose: params.purpose,
      destination: params.destination,
      customerId: params.customerId,
      code: rawOtpCode,
    });

    const created = await db.customerVerificationChallenge.create({
      data: {
        customerId: params.customerId,
        purpose: params.purpose,
        channel: params.channel,
        destination: params.destination,
        maskedDestination,
        codeHmac,
        bindingDigest,
        attempts: 0,
        maxAttempts: CHALLENGE_MAX_ATTEMPTS,
        resendAvailableAt,
        expiresAt,
      },
    });

    return {
      challengeId: created.id,
      rawBindingToken,
      rawOtpCode,
      maskedDestination,
      expiresAt,
      resendAvailableAt,
    };
  }

  async dispatchChallengeNotification(params: {
    channel: VerificationChannel;
    purpose: VerificationPurpose;
    destination: string;
    code: string;
    requestId?: string;
  }): Promise<void> {
    if (params.channel === 'email') {
      const subject =
        params.purpose === 'password_recovery'
          ? 'JerseyTZ Account Recovery Verification Code'
          : 'Verify your JerseyTZ account';
      const template =
        params.purpose === 'password_recovery'
          ? 'customer_password_recovery'
          : 'customer_email_verification';
      await this.notifications.sendEmailMessage({
        to: params.destination,
        template,
        subject,
        textBody: `Your JerseyTZ verification code is ${params.code}. It expires in 10 minutes. Never share this code with anyone.`,
        code: params.code,
        requestId: params.requestId,
      });
      return;
    }

    await this.notifications.sendSmsOtp({
      toPhone: params.destination,
      template:
        params.purpose === 'password_recovery'
          ? 'customer_password_recovery'
          : 'customer_phone_verification',
      messageText: `JerseyTZ verification code: ${params.code} (valid 10 min).`,
      code: params.code,
      requestId: params.requestId,
    });
  }

  async readActiveChallengeByBindingToken(rawBindingToken: string | undefined) {
    if (!rawBindingToken) return null;
    const bindingDigest = this.crypto.sha256Hex(rawBindingToken);
    const challenge = await this.prisma.customerVerificationChallenge.findUnique({
      where: { bindingDigest },
    });
    if (!challenge) return null;
    const now = new Date();
    if (
      challenge.consumedAt !== null ||
      challenge.invalidatedAt !== null ||
      challenge.expiresAt.getTime() <= now.getTime() ||
      challenge.attempts >= challenge.maxAttempts
    ) {
      return null;
    }
    return challenge;
  }

  /**
   * Atomically verifies and consumes a single-use verification challenge, enforcing:
   * - Expiration
   * - Maximum attempt threshold
   * - Purpose & destination binding
   * - Replay prevention via conditional `consumedAt: null` update
   */
  async verifyAndConsumeByBindingToken(params: {
    rawBindingToken: string;
    submittedCode: string;
    expectedChannel?: VerificationChannel;
  }) {
    const bindingDigest = this.crypto.sha256Hex(params.rawBindingToken);
    const challenge = await this.prisma.customerVerificationChallenge.findUnique({
      where: { bindingDigest },
      include: { customer: true },
    });

    if (!challenge || challenge.invalidatedAt !== null || challenge.consumedAt !== null) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VERIFICATION_CODE_INVALID',
        message: 'Invalid or already-used verification code.',
      });
    }

    if (params.expectedChannel && challenge.channel !== params.expectedChannel) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VERIFICATION_CHANNEL_MISMATCH',
        message: 'Verification code does not match the requested contact channel.',
      });
    }

    const now = new Date();
    if (challenge.expiresAt.getTime() <= now.getTime()) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VERIFICATION_CODE_EXPIRED',
        message: 'Verification code has expired. Request a new code.',
      });
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      throw new ApplicationException({
        status: HttpStatus.TOO_MANY_REQUESTS,
        code: 'VERIFICATION_ATTEMPTS_EXCEEDED',
        message: 'Maximum verification attempts exceeded. Request a new code.',
      });
    }

    const candidateHmac = this.crypto.computeOtpHmac({
      purpose: challenge.purpose,
      destination: challenge.destination,
      customerId: challenge.customerId,
      code: params.submittedCode,
    });

    const matches = this.crypto.verifyHexDigestConstantTime(challenge.codeHmac, candidateHmac);
    if (!matches) {
      const nextAttempts = challenge.attempts + 1;
      await this.prisma.customerVerificationChallenge.update({
        where: { id: challenge.id },
        data: {
          attempts: { increment: 1 },
          ...(nextAttempts >= challenge.maxAttempts ? { invalidatedAt: now } : {}),
        },
      });
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'VERIFICATION_CODE_INVALID',
        message: 'Invalid verification code.',
      });
    }

    // Atomic single-use consumption guard against concurrent replay requests
    const consumed = await this.prisma.customerVerificationChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
        invalidatedAt: null,
        attempts: { lt: challenge.maxAttempts },
        expiresAt: { gt: now },
      },
      data: {
        consumedAt: now,
      },
    });

    if (consumed.count !== 1) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'VERIFICATION_CODE_REPLAYED',
        message: 'Verification code has already been used.',
      });
    }

    return challenge;
  }

  async issuePasswordResetToken(
    customerId: string,
    channel: VerificationChannel,
    tx?: Prisma.TransactionClient,
  ): Promise<{ rawResetToken: string; expiresAt: Date }> {
    const db = tx ?? this.prisma;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);
    const { rawToken: rawResetToken, tokenDigest } = this.crypto.generateOpaqueToken(32);

    await db.customerPasswordResetToken.updateMany({
      where: { customerId, consumedAt: null, invalidatedAt: null },
      data: { invalidatedAt: now },
    });

    await db.customerPasswordResetToken.create({
      data: {
        customerId,
        channel,
        tokenDigest,
        expiresAt,
      },
    });

    return { rawResetToken, expiresAt };
  }

  async readPasswordResetStatus(rawResetToken: string | undefined): Promise<{
    status: 'verified' | 'expired' | 'invalid';
    expiresAt?: string;
  }> {
    if (!rawResetToken) return { status: 'invalid' };
    const tokenDigest = this.crypto.sha256Hex(rawResetToken);
    const row = await this.prisma.customerPasswordResetToken.findUnique({
      where: { tokenDigest },
    });
    if (!row || row.consumedAt !== null || row.invalidatedAt !== null) {
      return { status: 'invalid' };
    }
    if (row.expiresAt.getTime() <= Date.now()) {
      return { status: 'expired' };
    }
    return { status: 'verified', expiresAt: row.expiresAt.toISOString() };
  }
}
