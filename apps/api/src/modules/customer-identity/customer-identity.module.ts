import { Module } from '@nestjs/common';
import { CustomerAuthModule } from '../customer-auth/customer-auth.module.js';
import { CustomerIdentityController } from './customer-identity.controller.js';
import { CustomerIdentityService } from './customer-identity.service.js';

@Module({
  imports: [CustomerAuthModule],
  controllers: [CustomerIdentityController],
  providers: [CustomerIdentityService],
  exports: [CustomerIdentityService],
})
export class CustomerIdentityModule {}
