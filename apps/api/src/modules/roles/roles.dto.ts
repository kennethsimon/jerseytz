import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateRoleDto {
  @ApiProperty({ example: 'Regional Warehouse Supervisor' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ enum: ['all', 'selected', 'none'], default: 'selected' })
  @IsOptional()
  @IsIn(['all', 'selected', 'none'])
  locationScope?: 'all' | 'selected' | 'none';

  @ApiProperty({
    type: [String],
    description: 'Canonical permission IDs (least-privilege empty array allowed)',
  })
  @IsArray()
  @ArrayMaxSize(120)
  @IsString({ each: true })
  permissions!: string[];
}

export class UpdateRoleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ enum: ['all', 'selected', 'none'] })
  @IsOptional()
  @IsIn(['all', 'selected', 'none'])
  locationScope?: 'all' | 'selected' | 'none';

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(120)
  @IsString({ each: true })
  permissions?: string[];
}

export class DuplicateRoleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;
}

export class RoleResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: ['system-owner', 'default-template', 'custom'] })
  type!: 'system-owner' | 'default-template' | 'custom';
  @ApiProperty() protected!: boolean;
  @ApiProperty() archived!: boolean;
  @ApiProperty({ enum: ['all', 'selected', 'none'] })
  locationScope!: 'all' | 'selected' | 'none';
  @ApiProperty({ type: [String] }) permissions!: string[];
  @ApiProperty() assignedStaffCount!: number;
  @ApiProperty() updatedAt!: string;
}
