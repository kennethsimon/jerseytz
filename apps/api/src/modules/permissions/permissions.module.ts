import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DefaultDenyAuthorizationGuard } from './default-deny-auth.guard.js';
import { PermissionsSyncService } from './permissions-sync.service.js';
import { PermissionsController } from './permissions.controller.js';

@Global()
@Module({
  controllers: [PermissionsController],
  providers: [
    PermissionsSyncService,
    DefaultDenyAuthorizationGuard,
    {
      provide: APP_GUARD,
      useExisting: DefaultDenyAuthorizationGuard,
    },
  ],
  exports: [PermissionsSyncService, DefaultDenyAuthorizationGuard],
})
export class PermissionsModule {}
