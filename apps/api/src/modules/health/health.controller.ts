import { Controller, Get, Inject, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthCheck, type HealthCheckResult } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { PublicEndpoint } from '../../common/decorators/public.decorator.js';
import {
  HealthSummaryResponseDto,
  LivenessResponseDto,
  ReadinessResponseDto,
} from './health.dto.js';
import { HealthService } from './health.service.js';

@ApiTags('Health')
@SkipThrottle()
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(@Inject(HealthService) private readonly healthService: HealthService) {}

  @Get()
  @PublicEndpoint()
  @ApiOperation({
    summary: 'Safe overall health summary',
    description:
      'Returns high-level health status for the process and required backing services without exposing hostnames, connection strings, or internal details.',
  })
  @ApiOkResponse({ type: HealthSummaryResponseDto })
  @ApiServiceUnavailableResponse({ type: HealthSummaryResponseDto })
  async getSummary(@Res({ passthrough: true }) res: Response): Promise<HealthSummaryResponseDto> {
    const result = await this.healthService.getSafeSummary();
    res.status(result.httpStatus);
    return result.body;
  }

  @Get('live')
  @PublicEndpoint()
  @ApiOperation({
    summary: 'Process liveness probe',
    description:
      'Confirms the Node.js event loop and HTTP server are responsive. Does not fail if PostgreSQL or Redis are temporarily unavailable.',
  })
  @ApiOkResponse({ type: LivenessResponseDto })
  getLive(): LivenessResponseDto {
    return this.healthService.getLiveness();
  }

  @Get('ready')
  @PublicEndpoint()
  @HealthCheck()
  @ApiOperation({
    summary: 'Traffic readiness probe',
    description:
      'Verifies active connectivity to PostgreSQL and Redis. Returns HTTP 503 when any required dependency is unreachable.',
  })
  @ApiOkResponse({ type: ReadinessResponseDto })
  @ApiServiceUnavailableResponse({ type: ReadinessResponseDto })
  async getReady(): Promise<HealthCheckResult> {
    return this.healthService.checkReadiness();
  }
}
