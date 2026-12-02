import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { storageConfig, type StorageRuntimeConfig } from '../../config/storage.config.js';
import { QUEUE_NAMES } from '../../infrastructure/queues/queue.constants.js';
import { SecurityAuditModule } from '../security-audit/security-audit.module.js';
import { SessionsModule } from '../sessions/sessions.module.js';
import { StaffIdentityModule } from '../staff-identity/staff-identity.module.js';
import { MediaValidationService } from './media-validation.service.js';
import { AdminMediaController, PublicMediaController } from './media.controller.js';
import { MediaProcessor } from './media.processor.js';
import { MediaService } from './media.service.js';
import { IsolatedLocalObjectStorageAdapter } from './storage/local-test.storage-adapter.js';
import { OBJECT_STORAGE_PORT } from './storage/object-storage.port.js';
import { S3R2StorageAdapter } from './storage/s3-r2.storage-adapter.js';

const skipInfra = process.env.JERSEYTZ_SKIP_INFRA_CONNECT === '1';

@Module({
  imports: [
    SecurityAuditModule,
    SessionsModule,
    StaffIdentityModule,
    ...(skipInfra ? [] : [BullModule.registerQueue({ name: QUEUE_NAMES.MEDIA_PROCESSING })]),
  ],
  controllers: [AdminMediaController, PublicMediaController],
  providers: [
    MediaValidationService,
    {
      provide: OBJECT_STORAGE_PORT,
      inject: [storageConfig.KEY],
      useFactory: (cfg: StorageRuntimeConfig) => {
        if (cfg.provider === 'r2' || cfg.provider === 'local-s3') {
          return new S3R2StorageAdapter(cfg);
        }
        return new IsolatedLocalObjectStorageAdapter(cfg);
      },
    },
    MediaService,
    ...(skipInfra ? [] : [MediaProcessor]),
  ],
  exports: [MediaService, MediaValidationService, OBJECT_STORAGE_PORT],
})
export class MediaModule {}
