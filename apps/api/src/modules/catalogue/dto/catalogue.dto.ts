import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { categories, jerseyTypes, sizes } from '@jerseytz/contracts';
import {
  VALID_COLLECTION_RULE_FIELDS,
  VALID_COLLECTION_RULE_OPERATORS,
  VALID_PRODUCT_STATUSES,
} from '@jerseytz/domain';
import { OffsetPaginationQueryDto } from '../../../common/dto/pagination.dto.js';

const CATEGORY_IDS = categories.map(([id]) => id);
const JERSEY_TYPE_IDS = jerseyTypes.map(([id]) => id);

export class CatalogueMediaRefDto {
  @ApiProperty({ example: '/images/products/argentina.webp' })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  key!: string;

  @ApiPropertyOptional({ default: '' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  alt?: string;

  @ApiPropertyOptional({ enum: ['Front', 'Back', 'Side', 'Crest', 'Fabric', 'Lifestyle'] })
  @IsOptional()
  @IsIn(['Front', 'Back', 'Side', 'Crest', 'Fabric', 'Lifestyle'])
  view?: 'Front' | 'Back' | 'Side' | 'Crest' | 'Fabric' | 'Lifestyle';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  mediaAssetId?: string;
}

export class ProductPersonalizationInputDto {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  allowName?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  allowNumber?: boolean;

  @ApiPropertyOptional({ default: 5000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  fee?: number;

  @ApiPropertyOptional({ default: 14 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  maxNameLength?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(999)
  minNumber?: number;

  @ApiPropertyOptional({ default: 99 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(999)
  maxNumber?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  instructions?: string;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  players?: Array<{ name: string; number: string }>;
}

export class ProductVariantInputDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  id?: string;

  @ApiProperty({ enum: sizes })
  @IsIn(sizes)
  size!: (typeof sizes)[number];

  @ApiPropertyOptional({ default: 'default' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  editionCode?: string;

  @ApiProperty({ example: 'ARGENTINA-M' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  sku!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  barcode?: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  price?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  compareAtPrice?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  cost?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(20_000)
  weightGrams?: number | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  tracked?: boolean;

  @ApiPropertyOptional({ type: Number, default: 4, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  threshold?: number | null;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  reorderQuantity?: number;

  @ApiPropertyOptional({ enum: ['deny', 'allow-backorder'], default: 'deny' })
  @IsOptional()
  @IsIn(['deny', 'allow-backorder'])
  stockPolicy?: 'deny' | 'allow-backorder';

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  personalizationEligible?: boolean;
}

export class CreateOrUpdateProductDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  id?: string;

  @ApiProperty({ example: 'Taifa Stars 2026 Home Jersey' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({ example: 'taifa-stars-2026-home' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shortDescription?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  description?: string;

  @ApiPropertyOptional({ default: 'Football jersey' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  type?: string;

  @ApiProperty({ enum: CATEGORY_IDS })
  @IsIn(CATEGORY_IDS)
  category!: string;

  @ApiPropertyOptional({ enum: JERSEY_TYPE_IDS, default: 'home' })
  @IsOptional()
  @IsIn(JERSEY_TYPE_IDS)
  jerseyType?: string;

  @ApiProperty({ example: '2026' })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  season!: string;

  @ApiPropertyOptional({ example: 'Home jersey' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  edition?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  teamId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  brandId?: string | null;

  @ApiProperty({ example: 65000 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  price!: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  compareAtPrice?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  cost?: number | null;

  @ApiPropertyOptional({ enum: VALID_PRODUCT_STATUSES, default: 'draft' })
  @IsOptional()
  @IsIn(VALID_PRODUCT_STATUSES)
  status?: 'draft' | 'active' | 'archived';

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  visible?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  material?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  care?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  seoTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  seoDescription?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  aliases?: string[];

  @ApiPropertyOptional({ type: [CatalogueMediaRefDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CatalogueMediaRefDto)
  media?: CatalogueMediaRefDto[];

  @ApiPropertyOptional({ type: [ProductVariantInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ProductVariantInputDto)
  variants?: ProductVariantInputDto[];

  @ApiPropertyOptional({ type: ProductPersonalizationInputDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductPersonalizationInputDto)
  personalization?: ProductPersonalizationInputDto;
}

export class PatchProductDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shortDescription?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  type?: string;

  @ApiPropertyOptional({ enum: CATEGORY_IDS })
  @IsOptional()
  @IsIn(CATEGORY_IDS)
  category?: string;

  @ApiPropertyOptional({ enum: JERSEY_TYPE_IDS })
  @IsOptional()
  @IsIn(JERSEY_TYPE_IDS)
  jerseyType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  season?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  edition?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  teamId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  brandId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  price?: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  compareAtPrice?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  cost?: number | null;

  @ApiPropertyOptional({ enum: VALID_PRODUCT_STATUSES })
  @IsOptional()
  @IsIn(VALID_PRODUCT_STATUSES)
  status?: 'draft' | 'active' | 'archived';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  visible?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  material?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  care?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  seoTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  seoDescription?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  aliases?: string[];

  @ApiPropertyOptional({ type: [CatalogueMediaRefDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CatalogueMediaRefDto)
  media?: CatalogueMediaRefDto[];

  @ApiPropertyOptional({ type: [ProductVariantInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ProductVariantInputDto)
  variants?: ProductVariantInputDto[];

  @ApiPropertyOptional({ type: ProductPersonalizationInputDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductPersonalizationInputDto)
  personalization?: ProductPersonalizationInputDto;
}

export class PatchProductVariantDto {
  @ApiPropertyOptional({ enum: sizes })
  @IsOptional()
  @IsIn(sizes)
  size?: (typeof sizes)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  editionCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  sku?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  barcode?: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  price?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  compareAtPrice?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  cost?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(20_000)
  weightGrams?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  tracked?: boolean;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  threshold?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  reorderQuantity?: number;

  @ApiPropertyOptional({ enum: ['deny', 'allow-backorder'] })
  @IsOptional()
  @IsIn(['deny', 'allow-backorder'])
  stockPolicy?: 'deny' | 'allow-backorder';
}

export class BulkProductsOperationDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  productIds!: string[];

  @ApiProperty({
    enum: ['publish', 'unpublish', 'archive', 'assign-collection', 'set-featured'],
  })
  @IsIn(['publish', 'unpublish', 'archive', 'assign-collection', 'set-featured'])
  action!: 'publish' | 'unpublish' | 'archive' | 'assign-collection' | 'set-featured';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  collectionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  featured?: boolean;
}

export class ProductCsvImportDto {
  @ApiProperty({ description: 'Raw CSV text (max 250KB, max 500 rows)' })
  @IsString()
  @MinLength(1)
  @MaxLength(256_000)
  csvText!: string;
}

export class UpsertTeamDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  id?: string;

  @ApiProperty({ example: 'Simba SC' })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  shortName?: string;

  @ApiProperty({ enum: ['club', 'national'] })
  @IsIn(['club', 'national'])
  type!: 'club' | 'national';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  country?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  leagueId?: string | null;

  @ApiPropertyOptional({
    type: [String],
    description: 'Additional competition IDs (e.g. domestic + continental leagues)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  competitionIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  primaryColour?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  secondaryColour?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ enum: VALID_PRODUCT_STATUSES, default: 'active' })
  @IsOptional()
  @IsIn(VALID_PRODUCT_STATUSES)
  status?: 'draft' | 'active' | 'archived';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional({ type: CatalogueMediaRefDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => CatalogueMediaRefDto)
  image?: CatalogueMediaRefDto | null;
}

export class UpsertLeagueDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  id?: string;

  @ApiProperty({ example: 'Tanzania Premier League' })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  country?: string;

  @ApiPropertyOptional({
    enum: ['domestic_league', 'continental', 'international', 'cup', 'other'],
    default: 'domestic_league',
  })
  @IsOptional()
  @IsIn(['domestic_league', 'continental', 'international', 'cup', 'other'])
  competitionType?: 'domestic_league' | 'continental' | 'international' | 'cup' | 'other';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  order?: number;

  @ApiPropertyOptional({ enum: VALID_PRODUCT_STATUSES, default: 'active' })
  @IsOptional()
  @IsIn(VALID_PRODUCT_STATUSES)
  status?: 'draft' | 'active' | 'archived';

  @ApiPropertyOptional({ type: CatalogueMediaRefDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => CatalogueMediaRefDto)
  image?: CatalogueMediaRefDto | null;
}

export class UpsertBrandDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  id?: string;

  @ApiProperty({ example: 'adidas' })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  website?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  order?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  visible?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional({ enum: VALID_PRODUCT_STATUSES, default: 'active' })
  @IsOptional()
  @IsIn(VALID_PRODUCT_STATUSES)
  status?: 'draft' | 'active' | 'archived';

  @ApiPropertyOptional({ type: CatalogueMediaRefDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => CatalogueMediaRefDto)
  image?: CatalogueMediaRefDto | null;
}

export class UpsertSeasonDto {
  @ApiProperty({ example: '2025/26' })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  label!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isRetro?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  displayOrder?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CollectionRuleInputDto {
  @ApiProperty({ enum: VALID_COLLECTION_RULE_FIELDS })
  @IsIn(VALID_COLLECTION_RULE_FIELDS)
  field!: (typeof VALID_COLLECTION_RULE_FIELDS)[number];

  @ApiProperty({ enum: VALID_COLLECTION_RULE_OPERATORS })
  @IsIn(VALID_COLLECTION_RULE_OPERATORS)
  operator!: (typeof VALID_COLLECTION_RULE_OPERATORS)[number];

  @ApiProperty({ example: 'club' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  value!: string;
}

export class UpsertCollectionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  id?: string;

  @ApiProperty({ example: 'Club Jerseys' })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiProperty({ enum: ['manual', 'automated'] })
  @IsIn(['manual', 'automated'])
  type!: 'manual' | 'automated';

  @ApiPropertyOptional({ enum: ['all', 'any'], default: 'all' })
  @IsOptional()
  @IsIn(['all', 'any'])
  match?: 'all' | 'any';

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  productIds?: string[];

  @ApiPropertyOptional({ type: [CollectionRuleInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CollectionRuleInputDto)
  conditions?: CollectionRuleInputDto[];

  @ApiPropertyOptional({ enum: VALID_PRODUCT_STATUSES, default: 'draft' })
  @IsOptional()
  @IsIn(VALID_PRODUCT_STATUSES)
  status?: 'draft' | 'active' | 'archived';

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  visible?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  comingSoon?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  landing?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  order?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  seoTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  seoDescription?: string;

  @ApiPropertyOptional({ type: CatalogueMediaRefDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => CatalogueMediaRefDto)
  image?: CatalogueMediaRefDto | null;
}

export class PreviewCollectionRulesDto {
  @ApiProperty({ enum: ['all', 'any'] })
  @IsIn(['all', 'any'])
  match!: 'all' | 'any';

  @ApiProperty({ type: [CollectionRuleInputDto] })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CollectionRuleInputDto)
  conditions!: CollectionRuleInputDto[];
}

export class AdminCatalogueQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional({ enum: VALID_PRODUCT_STATUSES })
  @IsOptional()
  @IsIn(VALID_PRODUCT_STATUSES)
  status?: 'draft' | 'active' | 'archived';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  teamId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  brandId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  season?: string;
}

export class PublicProductsQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  team?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  league?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  brand?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  season?: string;

  @ApiPropertyOptional({ enum: sizes })
  @IsOptional()
  @IsIn(sizes)
  size?: (typeof sizes)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  edition?: string;

  @ApiPropertyOptional({ enum: CATEGORY_IDS })
  @IsOptional()
  @IsIn(CATEGORY_IDS)
  category?: string;

  @ApiPropertyOptional({ enum: JERSEY_TYPE_IDS })
  @IsOptional()
  @IsIn(JERSEY_TYPE_IDS)
  jerseyType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  collection?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({
    description: 'When "true", returns only jerseys with >=1 purchasable size',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  inStock?: 'true' | 'false';

  @ApiPropertyOptional({
    enum: ['relevance', 'newest', 'price_asc', 'price_desc', 'featured'],
    default: 'featured',
  })
  @IsOptional()
  @IsIn(['relevance', 'newest', 'price_asc', 'price_desc', 'featured'])
  sort?: 'relevance' | 'newest' | 'price_asc' | 'price_desc' | 'featured';
}

export class PublicSearchQueryDto extends OffsetPaginationQueryDto {
  @ApiProperty({ example: 'barcelona' })
  @IsString()
  @MaxLength(120)
  q!: string;
}
