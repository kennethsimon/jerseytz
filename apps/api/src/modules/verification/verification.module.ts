import { Global, Module } from '@nestjs/common';
import { DevAuthSandboxController } from './dev-sandbox.controller.js';
import { IdentityNotificationService } from './notification.service.js';
import { VerificationChallengeService } from './verification.service.js';

@Global()
@Module({
  controllers: [DevAuthSandboxController],
  providers: [IdentityNotificationService, VerificationChallengeService],
  exports: [IdentityNotificationService, VerificationChallengeService],
})
export class VerificationModule {}
