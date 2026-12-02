import { Module } from '@nestjs/common';
import { StaffAuthController } from './staff-auth.controller.js';
import { StaffAuthService } from './staff-auth.service.js';
import { StaffMfaService } from './staff-mfa.service.js';

@Module({
  controllers: [StaffAuthController],
  providers: [StaffAuthService, StaffMfaService],
  exports: [StaffAuthService, StaffMfaService],
})
export class StaffAuthModule {}
