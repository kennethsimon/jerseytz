import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  QUEUE_NAMES,
  type MediaProcessingJobPayload,
} from '../../infrastructure/queues/queue.constants.js';
import { MediaService } from './media.service.js';

@Processor(QUEUE_NAMES.MEDIA_PROCESSING)
export class MediaProcessor extends WorkerHost {
  private readonly logger = new Logger(MediaProcessor.name);

  constructor(@Inject(MediaService) private readonly mediaService: MediaService) {
    super();
  }

  async process(job: Job<MediaProcessingJobPayload>): Promise<{ status: string }> {
    this.logger.debug(
      `Processing media asset derivatives for asset=${job.data.mediaAssetId} (attempt ${job.attemptsMade + 1})`,
    );
    const updated = await this.mediaService.processAssetDerivatives(job.data.mediaAssetId);
    return { status: updated.status };
  }
}
