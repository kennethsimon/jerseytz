import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class StaffListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: ['invited', 'active', 'suspended', 'disabled'] })
  @IsOptional()
  @IsIn(['invited', 'active', 'suspended', 'disabled'])
  status?: 'invited' | 'active' | 'suspended' | 'disabled';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  roleId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  locationCode?: string;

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

export class CreateStaffInvitationDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  firstName!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  lastName!: string;

  @ApiProperty()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  jobTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  department?: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  roleId!: string;

  @ApiPropertyOptional({ enum: ['all', 'selected', 'none'], default: 'selected' })
  @IsOptional()
  @IsIn(['all', 'selected', 'none'])
  locationAccessMode?: 'all' | 'selected' | 'none';

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  assignedLocationIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  primaryLocationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;
}

export class RevokeStaffInvitationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class UpdateStaffMemberDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  lastName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  jobTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  department?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  roleId?: string;

  @ApiPropertyOptional({ enum: ['all', 'selected', 'none'] })
  @IsOptional()
  @IsIn(['all', 'selected', 'none'])
  locationAccessMode?: 'all' | 'selected' | 'none';

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  assignedLocationIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  primaryLocationId?: string;
}

export class AssignStaffRolesDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  primaryRoleId!: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  additionalRoleIds?: string[];

  @ApiPropertyOptional({ enum: ['all', 'selected', 'none'] })
  @IsOptional()
  @IsIn(['all', 'selected', 'none'])
  locationAccessMode?: 'all' | 'selected' | 'none';

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  assignedLocationIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  primaryLocationId?: string;
}

export class StaffStatusActionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class RegenerateRecoveryCodesDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;
}

export class ResetStaffMfaDto {
  @ApiProperty()
  @IsUUID()
  staffId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class UpdateSecurityPolicyDto {
  @ApiProperty({ minimum: 1, maximum: 168 })
  @IsInt()
  @Min(1)
  @Max(168)
  sessionDurationHours!: number;

  @ApiProperty({ minimum: 5, maximum: 480 })
  @IsInt()
  @Min(5)
  @Max(480)
  idleTimeoutMinutes!: number;

  @ApiProperty({ minimum: 10, maximum: 64 })
  @IsInt()
  @Min(10)
  @Max(64)
  passwordMinLength!: number;

  @ApiProperty({ enum: ['optional', 'owners-and-admins', 'all-staff'] })
  @IsIn(['optional', 'owners-and-admins', 'all-staff'])
  mfaPolicy!: 'optional' | 'owners-and-admins' | 'all-staff';

  @ApiProperty({ minimum: 3, maximum: 20 })
  @IsInt()
  @Min(3)
  @Max(20)
  maxLoginAttempts!: number;

  @ApiProperty({ minimum: 5, maximum: 1440 })
  @IsInt()
  @Min(5)
  @Max(1440)
  lockoutMinutes!: number;

  @ApiProperty({ minimum: 1, maximum: 336 })
  @IsInt()
  @Min(1)
  @Max(336)
  invitationExpiryHours!: number;

  @ApiProperty()
  @IsBoolean()
  requireReauthForSensitiveActions!: boolean;
}

export class UpdateOwnStaffProfileDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  firstName!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  lastName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  jobTitle?: string;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  preferences?: Record<string, unknown>;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mutedNotificationEvents?: string[];
}
