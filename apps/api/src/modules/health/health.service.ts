import { Inject, Injectable } from '@nestjs/common';
import {
  HealthCheckService,
  HealthIndicatorService,
  type HealthCheckResult,
  type HealthIndicatorResult,
} from '@nestjs/terminus';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import type { HealthSummaryResponseDto, LivenessResponseDto } from './health.dto.js';

@Injectable()
export class HealthService {
  constructor(
    @Inject(HealthCheckService) private readonly healthCheck: HealthCheckService,
    @Inject(HealthIndicatorService) private readonly indicator: HealthIndicatorService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  getLiveness(): LivenessResponseDto {
    return {
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async checkReadiness(): Promise<HealthCheckResult> {
    return this.healthCheck.check([
      () => this.checkDatabaseIndicator(),
      () => this.checkRedisIndicator(),
    ]);
  }

  async getSafeSummary(): Promise<{ httpStatus: 200 | 503; body: HealthSummaryResponseDto }> {
    const [dbUp, redisUp] = await Promise.all([this.prisma.ping(), this.redis.ping()]);
    const allUp = dbUp && redisUp;

    return {
      httpStatus: allUp ? 200 : 503,
      body: {
        status: allUp ? 'ok' : 'degraded',
        checks: {
          process: 'up',
          database: dbUp ? 'up' : 'down',
          redis: redisUp ? 'up' : 'down',
        },
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    };
  }

  private async checkDatabaseIndicator(): Promise<HealthIndicatorResult> {
    const check = this.indicator.check('database');
    const healthy = await this.prisma.ping();
    return healthy ? check.up() : check.down();
  }

  private async checkRedisIndicator(): Promise<HealthIndicatorResult> {
    const check = this.indicator.check('redis');
    const healthy = await this.redis.ping();
    return healthy ? check.up() : check.down();
  }
}
