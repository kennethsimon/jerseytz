import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job, Queue } from 'bullmq';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

export const commerceQueueName = 'commerce-events';

@Injectable()
export class CommerceOutboxRelay implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private inFlight?: Promise<void>;
  private readonly logger = new Logger(CommerceOutboxRelay.name);

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @InjectQueue(commerceQueueName) private readonly queue: Queue,
  ) {}

  onModuleInit() {
    const sweep = () => {
      if (this.inFlight) return;
      this.inFlight = this.publish()
        .catch(() => this.logger.warn('Commerce events are pending. The relay will retry.'))
        .finally(() => {
          this.inFlight = undefined;
        });
    };
    this.timer = setInterval(sweep, 10000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.inFlight;
  }

  private async publish() {
    const rows = await this.db.commerceOutboxEvent.findMany({
      where: { dispatchedAt: null },
      orderBy: { createdAt: 'asc' },
      take: 50,
      select: { id: true },
    });
    if (rows.length)
      await this.queue.addBulk(
        rows.map(row => ({
          name: 'record-event',
          data: { id: row.id },
          opts: {
            jobId: row.id,
            removeOnFail: true,
            removeOnComplete: { age: 3600, count: 500 },
          },
        })),
      );
  }
}

@Processor(commerceQueueName)
export class CommerceEventProcessor extends WorkerHost {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {
    super();
  }

  async process(job: Job<{ id: string }>) {
    await this.db.commerceOutboxEvent.updateMany({
      where: { id: job.data.id, dispatchedAt: null },
      data: { dispatchedAt: new Date() },
    });
  }
}
