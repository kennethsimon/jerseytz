import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { ALLOWED_MEDIA_MIME_TYPES } from './media-validation.service.js';

export const MEDIA_CATEGORIES = [
  'products',
  'teams',
  'leagues',
  'brands',
  'collections',
  'storefront',
] as const;

export class InitiateMediaUploadDto {
  @ApiProperty({ example: 'taifa-stars-home-front.webp' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  filename!: string;

  @ApiProperty({ enum: ALLOWED_MEDIA_MIME_TYPES, example: 'image/webp' })
  @IsIn(ALLOWED_MEDIA_MIME_TYPES)
  contentType!: (typeof ALLOWED_MEDIA_MIME_TYPES)[number];

  @ApiProperty({ example: 245000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(52_428_800)
  byteSize!: number;

  @ApiPropertyOptional({ enum: MEDIA_CATEGORIES, default: 'products' })
  @IsOptional()
  @IsIn(MEDIA_CATEGORIES)
  category?: (typeof MEDIA_CATEGORIES)[number];

  @ApiPropertyOptional({ example: 'Tanzania 2026 Home Jersey front view' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  altText?: string;
}

export class CompleteMediaUploadDto {
  @ApiPropertyOptional({ example: 'Tanzania 2026 Home Jersey front view' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  altText?: string;

  @ApiPropertyOptional({
    description:
      'When true (default for interactive product/library uploads), waits for derivative generation so the asset is immediately ready.',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  awaitProcessing?: boolean;
}

export class UpdateMediaAssetDto {
  @ApiPropertyOptional({ example: 'Updated accessible alt description' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  altText?: string;

  @ApiPropertyOptional({ enum: MEDIA_CATEGORIES })
  @IsOptional()
  @IsIn(MEDIA_CATEGORIES)
  category?: (typeof MEDIA_CATEGORIES)[number];
}

export class ListMediaAssetsQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional({ description: 'Search by filename, storage key, or alt text' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional({ enum: MEDIA_CATEGORIES })
  @IsOptional()
  @IsIn(MEDIA_CATEGORIES)
  category?: string;

  @ApiPropertyOptional({ enum: ['pending', 'processing', 'ready', 'failed', 'archived'] })
  @IsOptional()
  @IsIn(['pending', 'processing', 'ready', 'failed', 'archived'])
  status?: 'pending' | 'processing' | 'ready' | 'failed' | 'archived';

  @ApiPropertyOptional({ enum: ['all', 'used', 'unused'], default: 'all' })
  @IsOptional()
  @IsIn(['all', 'used', 'unused'])
  usage?: 'all' | 'used' | 'unused';
}

export class MediaUsageReferenceDto {
  @ApiProperty({ example: 'product' })
  entityType!: 'product' | 'team' | 'league' | 'brand' | 'collection';

  @ApiProperty({ example: 'argentina' })
  entityId!: string;

  @ApiProperty({ example: 'Argentina' })
  label!: string;
}

export class MediaAssetResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  storageProvider!: string;

  @ApiProperty()
  key!: string;

  @ApiProperty()
  url!: string;

  @ApiProperty()
  originalFilename!: string;

  @ApiProperty()
  mimeType!: string;

  @ApiProperty()
  byteSize!: number;

  @ApiProperty({ type: Number, nullable: true })
  width!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  height!: number | null;

  @ApiProperty()
  altText!: string;

  @ApiProperty()
  category!: string;

  @ApiProperty({ enum: ['pending', 'processing', 'ready', 'failed', 'archived'] })
  status!: string;

  @ApiProperty({ type: String, nullable: true })
  processingError!: string | null;

  @ApiProperty({ type: Object })
  variants!: Record<string, { url: string; width: number; height: number; byteSize: number }>;

  @ApiProperty({ type: [MediaUsageReferenceDto] })
  usageReferences!: MediaUsageReferenceDto[];

  @ApiProperty()
  usageCount!: number;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}

export class InitiateMediaUploadResponseDto {
  @ApiProperty()
  uploadId!: string;

  @ApiProperty()
  uploadUrl!: string;

  @ApiProperty({ example: 'PUT' })
  method!: 'PUT';

  @ApiProperty({ type: Object })
  headers!: Record<string, string>;

  @ApiProperty()
  expiresAt!: string;

  @ApiProperty()
  maxBytes!: number;
}
