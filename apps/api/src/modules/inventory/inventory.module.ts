import {
  Inject,
  Injectable,
  Logger,
  Module,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { SecurityAuditModule } from '../security-audit/security-audit.module.js';
import { InventoryController } from './inventory.controller.js';
import { InventoryService } from './inventory.service.js';

@Injectable()
class ReservationExpiry implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(@Inject(InventoryService) private readonly inventory: InventoryService) {}

  onModuleInit() {
    if (process.env.JERSEYTZ_SKIP_INFRA_CONNECT === '1') return;
    this.timer = setInterval(() => void this.expire(), 30_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private async expire() {
    if (this.running) return;
    this.running = true;
    try {
      await this.inventory.expireReservations();
    } catch (error) {
      new Logger(ReservationExpiry.name).error('Reservation expiry sweep failed.', error);
    } finally {
      this.running = false;
    }
  }
}

@Module({
  imports: [SecurityAuditModule],
  controllers: [InventoryController],
  providers: [InventoryService, ReservationExpiry],
  exports: [InventoryService],
})
export class InventoryModule {}
