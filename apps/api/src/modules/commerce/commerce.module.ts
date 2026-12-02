import { BullModule } from '@nestjs/bullmq';
import {
  Inject,
  Injectable,
  Logger,
  Module,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { PersonalizationModule } from '../personalization/personalization.module.js';
import { SessionsModule } from '../sessions/sessions.module.js';
import { AdminCommerceController, CommerceController } from './commerce.controller.js';
import { CommerceOperationsController } from './operations.controller.js';
import { CommerceOperations } from './operations.service.js';
import {
  CommerceEventProcessor,
  CommerceOutboxRelay,
  commerceQueueName,
} from './commerce.processor.js';
import { CommerceService } from './commerce.service.js';

@Injectable()
class CommerceExpiry implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private inFlight?: Promise<void>;
  private readonly logger = new Logger(CommerceExpiry.name);

  constructor(@Inject(CommerceService) private readonly commerce: CommerceService) {}

  onModuleInit() {
    if (process.env.JERSEYTZ_SKIP_INFRA_CONNECT === '1') return;
    const sweep = () => {
      if (this.inFlight) return;
      this.inFlight = this.commerce
        .expireOrders()
        .catch(() => this.logger.error('Pending order expiration sweep failed.'))
        .finally(() => {
          this.inFlight = undefined;
        });
    };
    this.timer = setInterval(sweep, 30_000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.inFlight;
  }
}

const queuesAvailable = process.env.JERSEYTZ_SKIP_INFRA_CONNECT !== '1';

@Module({
  imports: [
    InventoryModule,
    PersonalizationModule,
    SessionsModule,
    ...(queuesAvailable ? [BullModule.registerQueue({ name: commerceQueueName })] : []),
  ],
  controllers: [CommerceController, AdminCommerceController, CommerceOperationsController],
  providers: [
    CommerceService,
    CommerceExpiry,
    CommerceOperations,
    ...(queuesAvailable ? [CommerceOutboxRelay, CommerceEventProcessor] : []),
  ],
  exports: [CommerceService, CommerceOperations],
})
export class CommerceModule {}
