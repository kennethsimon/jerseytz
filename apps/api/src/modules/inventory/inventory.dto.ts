import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { InventoryLocationType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../../common/dto/pagination.dto.js';
import type { InventoryAdjustmentOperation } from '@jerseytz/domain';

const operations = [
  'receive',
  'remove',
  'set',
  'correct',
  'damage',
  'restore',
  'opening_balance',
] as const;

export class StockLineDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) variantId!: string;
  @ApiProperty() @IsInt() @Min(0) @Max(1_000_000_000) quantity!: number;
}
export class PositiveStockLineDto extends StockLineDto {
  @ApiProperty({ minimum: 1 }) @Min(1) declare quantity: number;
}
export class AdjustmentLineDto extends StockLineDto {
  @ApiProperty({ enum: operations }) @IsIn(operations) operation!: InventoryAdjustmentOperation;
}
export class AdjustmentDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) locationId!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(60) reason!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) externalRef?: string;
  @ApiProperty({ type: [AdjustmentLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AdjustmentLineDto)
  items!: AdjustmentLineDto[];
}
export class TransferDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) sourceLocationId!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) destinationLocationId!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @ApiProperty({ type: [PositiveStockLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PositiveStockLineDto)
  items!: PositiveStockLineDto[];
}
export class ReceiptDto {
  @ApiPropertyOptional({ type: [PositiveStockLineDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PositiveStockLineDto)
  items?: PositiveStockLineDto[];
}
export class StartCountDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) locationId!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(80, { each: true })
  variantIds!: string[];
}
export class CompleteCountDto {
  @ApiProperty({ type: [StockLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => StockLineDto)
  items!: StockLineDto[];
}
export class InventoryQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) locationId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) variantId?: string;
}
class LocationMetadataDto {
  @ApiPropertyOptional({ enum: InventoryLocationType })
  @IsOptional()
  @IsEnum(InventoryLocationType)
  type?: InventoryLocationType;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) region?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) district?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(240) street?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) contact?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() fulfillmentEligible?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() pickupEligible?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isDefault?: boolean;
}
export class UpdateLocationDto extends LocationMetadataDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]{0,39}$/)
  code?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/\S/) @MaxLength(160) name?: string;
}
export class CreateLocationDto extends LocationMetadataDto {
  @ApiProperty() @IsString() @Matches(/^[A-Z0-9][A-Z0-9_-]{0,39}$/) code!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(160) name!: string;
}

export class CountProgressLineDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) variantId!: string;
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  countedOnHand?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) notes?: string;
}
export class CountProgressDto {
  @ApiPropertyOptional({ enum: ['draft', 'in_progress', 'ready_for_review', 'cancelled'] })
  @IsOptional()
  @IsIn(['draft', 'in_progress', 'ready_for_review', 'cancelled'])
  status?: 'draft' | 'in_progress' | 'ready_for_review' | 'cancelled';
  @ApiPropertyOptional({ type: [CountProgressLineDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CountProgressLineDto)
  lines?: CountProgressLineDto[];
}

export class ConfigureInventoryVariantsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  variantIds!: string[];

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  lowStockThreshold?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  reorderQuantity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  tracked?: boolean;

  @ApiPropertyOptional({ enum: ['deny', 'allow-backorder'] })
  @IsOptional()
  @IsIn(['deny', 'allow-backorder'])
  policy?: 'deny' | 'allow-backorder';
}

export class InventoryPolicyDto {
  @ApiProperty() @IsInt() @Min(0) @Max(10_000) defaultLowStockThreshold!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(100_000) defaultReorderQuantity!: number;
  @ApiProperty({ enum: ['show-disabled', 'hide-variants', 'hide-products'] })
  @IsIn(['show-disabled', 'hide-variants', 'hide-products'])
  outOfStockBehavior!: 'show-disabled' | 'hide-variants' | 'hide-products';
  @ApiProperty() @IsBoolean() showIncoming!: boolean;
  @ApiProperty() @IsBoolean() showUnavailable!: boolean;
}
