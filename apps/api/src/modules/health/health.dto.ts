import { ApiProperty } from '@nestjs/swagger';

export class DependencyStatusItemDto {
  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  status: 'up' | 'down';
}

export class LivenessResponseDto {
  @ApiProperty({ enum: ['ok'], example: 'ok' })
  status: 'ok';

  @ApiProperty({ example: 42 })
  uptimeSeconds: number;

  @ApiProperty({ example: '2026-12-01T09:35:00.000Z' })
  timestamp: string;
}

export class ReadinessIndicatorsDto {
  @ApiProperty({ type: () => DependencyStatusItemDto })
  database: DependencyStatusItemDto;

  @ApiProperty({ type: () => DependencyStatusItemDto })
  redis: DependencyStatusItemDto;
}

export class ReadinessResponseDto {
  @ApiProperty({ enum: ['ok', 'error'], example: 'ok' })
  status: 'ok' | 'error';

  @ApiProperty({ type: () => ReadinessIndicatorsDto, required: false })
  info?: Partial<ReadinessIndicatorsDto>;

  @ApiProperty({ type: () => ReadinessIndicatorsDto, required: false })
  error?: Partial<ReadinessIndicatorsDto>;

  @ApiProperty({ type: () => ReadinessIndicatorsDto })
  details: ReadinessIndicatorsDto;
}

export class HealthSummaryChecksDto {
  @ApiProperty({ enum: ['up'], example: 'up' })
  process: 'up';

  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  database: 'up' | 'down';

  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  redis: 'up' | 'down';
}

export class HealthSummaryResponseDto {
  @ApiProperty({ enum: ['ok', 'degraded'], example: 'ok' })
  status: 'ok' | 'degraded';

  @ApiProperty({ type: () => HealthSummaryChecksDto })
  checks: HealthSummaryChecksDto;

  @ApiProperty({ example: 42 })
  uptimeSeconds: number;

  @ApiProperty({ example: '2026-12-01T09:35:00.000Z' })
  timestamp: string;
}
