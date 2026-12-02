import { Controller, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import type { AuditOutcome } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import { RequirePermissions } from '../permissions/auth.decorators.js';
import { SecurityAuditService } from './security-audit.service.js';

export class AuditEventsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  eventType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  actorStaffId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  actorCustomerId?: string;

  @ApiPropertyOptional({ enum: ['success', 'denied', 'failed'] })
  @IsOptional()
  @IsIn(['success', 'denied', 'failed'])
  outcome?: AuditOutcome;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class SecurityAuditEventDto {
  @ApiProperty() id!: string;
  @ApiProperty() reference!: string;
  @ApiProperty() eventType!: string;
  @ApiProperty() category!: string;
  @ApiProperty({ enum: ['customer', 'staff', 'system', 'anonymous'] }) actorType!: string;
  @ApiProperty({ nullable: true }) actorStaffId!: string | null;
  @ApiProperty({ nullable: true }) actorCustomerId!: string | null;
  @ApiProperty() actorLabel!: string;
  @ApiProperty() actorRoleLabel!: string;
  @ApiProperty() targetType!: string;
  @ApiProperty() targetId!: string;
  @ApiProperty() targetLabel!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: ['success', 'denied', 'failed'] }) outcome!: string;
  @ApiProperty() reason!: string;
  @ApiProperty({ nullable: true }) requestId!: string | null;
  @ApiProperty({ nullable: true }) ipAddress!: string | null;
  @ApiProperty({ type: Object }) metadata!: unknown;
  @ApiProperty() createdAt!: string;
}

export class AuditPaginationMetaDto {
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() total!: number;
  @ApiProperty() totalPages!: number;
}

export class SecurityAuditEventListResponseDto {
  @ApiProperty({ type: [SecurityAuditEventDto] })
  items!: SecurityAuditEventDto[];

  @ApiProperty({ type: AuditPaginationMetaDto })
  meta!: AuditPaginationMetaDto;
}

@ApiTags('Admin Security Audit')
@ApiCookieAuth('staffSessionCookie')
@Controller('admin/security/audit-events')
export class SecurityAuditController {
  constructor(@Inject(SecurityAuditService) private readonly audit: SecurityAuditService) {}

  @Get()
  @RequirePermissions('audit_logs.read')
  @ApiOperation({ summary: 'Query append-only redacted security and administrative audit events' })
  @ApiOkResponse({ type: SecurityAuditEventListResponseDto })
  async listEvents(
    @Query() query: AuditEventsQueryDto,
  ): Promise<SecurityAuditEventListResponseDto> {
    return this.audit.listEvents(query);
  }

  @Get(':id')
  @RequirePermissions('audit_logs.read')
  @ApiOperation({ summary: 'Retrieve a single security audit event by ID' })
  @ApiOkResponse({ type: SecurityAuditEventDto })
  async getEvent(@Param('id', new ParseUUIDPipe()) id: string): Promise<SecurityAuditEventDto> {
    const event = await this.audit.getEventById(id);
    if (!event) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'AUDIT_EVENT_NOT_FOUND',
        message: 'Security audit event not found.',
      });
    }
    return event;
  }
}
