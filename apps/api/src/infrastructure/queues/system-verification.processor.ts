import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError, type Job } from 'bullmq';
import {
  QUEUE_NAMES,
  type SystemVerificationJobPayload,
  type SystemVerificationJobResult,
} from './queue.constants.js';

/**
 * Isolated infrastructure verification worker registered strictly in test/verification runs.
 * Never exposed via public HTTP endpoints; proves end-to-end BullMQ job delivery,
 * exponential retry handling, unrecoverable failure handling, and graceful worker shutdown.
 */
@Injectable()
@Processor(QUEUE_NAMES.SYSTEM_VERIFICATION)
export class SystemVerificationProcessor extends WorkerHost {
  private readonly logger = new Logger(SystemVerificationProcessor.name);
  private readonly attemptTracker = new Map<string, number>();

  async process(
    job: Job<SystemVerificationJobPayload, SystemVerificationJobResult>,
  ): Promise<SystemVerificationJobResult> {
    const jobKey = job.id ?? job.data.correlationId;
    const seen = (this.attemptTracker.get(jobKey) ?? 0) + 1;
    this.attemptTracker.set(jobKey, seen);

    this.logger.debug(
      `Processing verification job id=${job.id} correlationId=${job.data.correlationId} attempt=${seen}`,
    );

    if (job.data.operation === 'fail-permanent') {
      throw new UnrecoverableError('Simulated permanent job failure');
    }

    if (job.data.operation === 'fail-transient' && seen <= (job.data.failTimesBeforeSuccess ?? 1)) {
      throw new Error(`Simulated transient failure on attempt ${seen}`);
    }

    return {
      processedAt: new Date().toISOString(),
      correlationId: job.data.correlationId,
      attemptsMade: seen,
    };
  }
}
