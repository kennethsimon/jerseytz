import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export const DEFAULT_PAGE_LIMIT = 25;
export const MAX_PAGE_LIMIT = 100;

export class CursorPaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Opaque base64url pagination cursor returned by a previous response.',
    example: 'eyJpZCI6IjAxOTM4YjBiLTAwMDAtNzAwMC04MDAwLTAwMDAwMDAwMDAwMSJ9',
  })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: 'cursor must be a valid base64url token.',
  })
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Maximum number of records to return (1–100).',
    default: DEFAULT_PAGE_LIMIT,
    minimum: 1,
    maximum: MAX_PAGE_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_LIMIT)
  limit: number = DEFAULT_PAGE_LIMIT;
}

export class OffsetPaginationQueryDto {
  @ApiPropertyOptional({
    description: '1-based page number for bounded administrative table views.',
    default: 1,
    minimum: 1,
    maximum: 10_000,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page: number = 1;

  @ApiPropertyOptional({
    description: 'Maximum number of records per page (1–100).',
    default: DEFAULT_PAGE_LIMIT,
    minimum: 1,
    maximum: MAX_PAGE_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_LIMIT)
  limit: number = DEFAULT_PAGE_LIMIT;
}

export class CursorPaginationMetaDto {
  @ApiProperty({ type: String, nullable: true, example: null })
  nextCursor: string | null;

  @ApiProperty({ example: false })
  hasNextPage: boolean;

  @ApiProperty({ example: 25 })
  limit: number;
}
