import { Module } from '@nestjs/common';
import { StaffAuthModule } from '../staff-auth/staff-auth.module.js';
import { StaffIdentityController } from './staff-identity.controller.js';
import { StaffIdentityService } from './staff-identity.service.js';

@Module({
  imports: [StaffAuthModule],
  controllers: [StaffIdentityController],
  providers: [StaffIdentityService],
  exports: [StaffIdentityService],
})
export class StaffIdentityModule {}
