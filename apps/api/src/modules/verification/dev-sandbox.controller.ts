import { Controller, Delete, Get, HttpCode, HttpStatus, Inject, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { IdentityNotificationService } from './notification.service.js';

/**
 * Strictly local development / automated test sandbox outbox inspector.
 * Excluded from Swagger and throws 404 ROUTE_NOT_FOUND unless ENABLE_DEV_AUTH_SANDBOX=true
 * (which env.schema.ts forbids in staging and production).
 */
@ApiExcludeController()
@Controller('dev/testing/outbox')
export class DevAuthSandboxController {
  constructor(
    @Inject(IdentityNotificationService)
    private readonly notifications: IdentityNotificationService,
  ) {}

  @Get()
  @Public()
  listMessages(@Query('destination') destination?: string, @Query('template') template?: string) {
    return {
      items: this.notifications.readDevSandboxMessages({ destination, template }),
    };
  }

  @Delete()
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  clearMessages(): void {
    this.notifications.clearDevSandboxMessages();
  }
}
