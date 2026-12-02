import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import { maskEmail, maskPhone } from '@jerseytz/domain';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import { SECURITY_CONFIG_KEY, type SecurityRuntimeConfig } from '../../config/security.config.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

export interface DevCapturedMessage {
  id: string;
  channel: 'email' | 'phone';
  template: string;
  destination: string;
  maskedDestination: string;
  subject?: string;
  code?: string;
  token?: string;
  actionUrl?: string;
  createdAt: string;
}

export interface NotificationDeliveryResult {
  delivered: boolean;
  status: 'sent_smtp' | 'captured_dev' | 'provider_unconfigured';
  maskedDestination: string;
}

@Injectable()
export class IdentityNotificationService {
  private readonly security: SecurityRuntimeConfig;
  private transporter: Transporter | null = null;
  private readonly devSandboxBuffer: DevCapturedMessage[] = [];

  constructor(
    @Inject(ConfigService) private readonly configService: ConfigService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {
    this.security = this.configService.getOrThrow<SecurityRuntimeConfig>(SECURITY_CONFIG_KEY);
    if (this.security.smtpHost) {
      this.transporter = nodemailer.createTransport({
        host: this.security.smtpHost,
        port: this.security.smtpPort,
        secure: this.security.smtpSecure,
        ...(this.security.smtpUser
          ? {
              auth: {
                user: this.security.smtpUser,
                pass: this.security.smtpPass ?? '',
              },
            }
          : {}),
      });
    }
  }

  private captureForDevSandbox(msg: Omit<DevCapturedMessage, 'id' | 'createdAt'>): void {
    if (!this.security.enableDevAuthSandbox) return;
    this.devSandboxBuffer.unshift({
      ...msg,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
    });
    if (this.devSandboxBuffer.length > 200) {
      this.devSandboxBuffer.length = 200;
    }
  }

  readDevSandboxMessages(filter?: {
    destination?: string;
    template?: string;
  }): DevCapturedMessage[] {
    if (!this.security.enableDevAuthSandbox) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'ROUTE_NOT_FOUND',
        message: 'Requested endpoint was not found.',
      });
    }
    const dest = filter?.destination?.trim().toLowerCase();
    return this.devSandboxBuffer.filter(item => {
      if (dest && item.destination.toLowerCase() !== dest) return false;
      if (filter?.template && item.template !== filter.template) return false;
      return true;
    });
  }

  clearDevSandboxMessages(): void {
    if (!this.security.enableDevAuthSandbox) return;
    this.devSandboxBuffer.length = 0;
  }

  async sendEmailMessage(params: {
    to: string;
    template:
      | 'customer_email_verification'
      | 'customer_password_recovery'
      | 'staff_invitation'
      | 'security_notification';
    subject: string;
    textBody: string;
    code?: string;
    token?: string;
    actionUrl?: string;
    requestId?: string;
    requireConfiguredInProd?: boolean;
  }): Promise<NotificationDeliveryResult> {
    const maskedDestination = maskEmail(params.to) ?? '•••@•••';
    const isProdLike = this.security.stage === 'production' || this.security.stage === 'staging';

    if (this.transporter) {
      await this.transporter.sendMail({
        from: this.security.smtpFrom,
        to: params.to,
        subject: params.subject,
        text: params.textBody,
      });
      this.captureForDevSandbox({
        channel: 'email',
        template: params.template,
        destination: params.to,
        maskedDestination,
        subject: params.subject,
        code: params.code,
        token: params.token,
        actionUrl: params.actionUrl,
      });
      await this.prisma.authNotificationRecord.create({
        data: {
          channel: 'email',
          template: params.template,
          recipientMasked: maskedDestination,
          status: 'sent_smtp',
          providerMessage: 'Delivered via configured SMTP relay.',
          requestId: params.requestId ?? null,
        },
      });
      return { delivered: true, status: 'sent_smtp', maskedDestination };
    }

    if (isProdLike && params.requireConfiguredInProd !== false) {
      await this.prisma.authNotificationRecord.create({
        data: {
          channel: 'email',
          template: params.template,
          recipientMasked: maskedDestination,
          status: 'provider_unconfigured',
          providerMessage: 'Transactional email provider is not configured.',
          requestId: params.requestId ?? null,
        },
      });
      throw new ApplicationException({
        status: HttpStatus.SERVICE_UNAVAILABLE,
        code: 'EMAIL_PROVIDER_UNAVAILABLE',
        message: 'Transactional email delivery is currently unavailable.',
      });
    }

    if (this.security.enableDevAuthSandbox) {
      this.captureForDevSandbox({
        channel: 'email',
        template: params.template,
        destination: params.to,
        maskedDestination,
        subject: params.subject,
        code: params.code,
        token: params.token,
        actionUrl: params.actionUrl,
      });
      await this.prisma.authNotificationRecord.create({
        data: {
          channel: 'email',
          template: params.template,
          recipientMasked: maskedDestination,
          status: 'captured_dev',
          providerMessage: 'Captured in local development sandbox (SMTP_HOST unset).',
          requestId: params.requestId ?? null,
        },
      });
      return { delivered: true, status: 'captured_dev', maskedDestination };
    }

    return { delivered: false, status: 'provider_unconfigured', maskedDestination };
  }

  async sendSmsOtp(params: {
    toPhone: string;
    template: 'customer_phone_verification' | 'customer_password_recovery';
    messageText: string;
    code: string;
    requestId?: string;
  }): Promise<NotificationDeliveryResult> {
    const maskedDestination = maskPhone(params.toPhone) ?? '+255 ••• •••';

    if (
      this.security.smsProviderMode === 'dev_sandbox' &&
      this.security.enableDevAuthSandbox &&
      this.security.stage !== 'production' &&
      this.security.stage !== 'staging'
    ) {
      this.captureForDevSandbox({
        channel: 'phone',
        template: params.template,
        destination: params.toPhone,
        maskedDestination,
        code: params.code,
      });
      await this.prisma.authNotificationRecord.create({
        data: {
          channel: 'phone',
          template: params.template,
          recipientMasked: maskedDestination,
          status: 'captured_dev',
          providerMessage: 'Captured in local Tanzania SMS test sandbox.',
          requestId: params.requestId ?? null,
        },
      });
      return { delivered: true, status: 'captured_dev', maskedDestination };
    }

    await this.prisma.authNotificationRecord.create({
      data: {
        channel: 'phone',
        template: params.template,
        recipientMasked: maskedDestination,
        status: 'provider_unconfigured',
        providerMessage: 'Tanzania SMS provider is not configured.',
        requestId: params.requestId ?? null,
      },
    });

    throw new ApplicationException({
      status: HttpStatus.SERVICE_UNAVAILABLE,
      code: 'SMS_PROVIDER_UNAVAILABLE',
      message: 'SMS verification is not currently configured. Please use email verification.',
    });
  }
}
