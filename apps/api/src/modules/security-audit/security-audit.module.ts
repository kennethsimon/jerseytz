import { Global, Module } from '@nestjs/common';
import { SecurityAuditController } from './security-audit.controller.js';
import { SecurityAuditService } from './security-audit.service.js';

@Global()
@Module({
  controllers: [SecurityAuditController],
  providers: [SecurityAuditService],
  exports: [SecurityAuditService],
})
export class SecurityAuditModule {}
