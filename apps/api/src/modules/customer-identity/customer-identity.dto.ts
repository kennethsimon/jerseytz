import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import {
  SafeCustomerProjectionDto,
  VerificationChallengeSummaryDto,
} from '../customer-auth/customer-auth.dto.js';

export class UpdateCustomerProfileDto {
  @ApiProperty({ example: 'Amina' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  firstName!: string;

  @ApiProperty({ example: 'Mwakasege' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  lastName!: string;

  @ApiPropertyOptional({ example: 'amina@example.co.tz' })
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({ example: '+255712345678' })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @ApiPropertyOptional({
    description: 'Required when modifying a verified email address or phone number',
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  currentPassword?: string;
}

export class UpdateCustomerPreferencesDto {
  @ApiProperty()
  @IsBoolean()
  releases!: boolean;

  @ApiProperty()
  @IsBoolean()
  offers!: boolean;

  @ApiProperty()
  @IsBoolean()
  collections!: boolean;

  @ApiProperty()
  @IsBoolean()
  news!: boolean;
}

export class CustomerAddressInputDto {
  @ApiProperty({ example: 'Home' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  label!: string;

  @ApiProperty({ example: 'Amina Mwakasege' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  recipient!: string;

  @ApiProperty({ example: '+255712345678' })
  @IsString()
  @MinLength(9)
  @MaxLength(24)
  phone!: string;

  @ApiProperty({ example: '07' })
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  region!: string;

  @ApiProperty({ example: '07-02' })
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  district!: string;

  @ApiPropertyOptional({ example: '07-02-01' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  ward?: string;

  @ApiProperty({ example: 'Haile Selassie Road' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  street!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  building?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  landmark?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  instructions?: string;
}

export class CustomerAddressResponseDto extends CustomerAddressInputDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  isDefault!: boolean;
}

export class CustomerSessionItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() deviceLabel!: string;
  @ApiProperty({ nullable: true }) ipAddress!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() lastActivityAt!: string;
  @ApiProperty() expiresAt!: string;
  @ApiProperty() isCurrent!: boolean;
}

export class CustomerSessionListResponseDto {
  @ApiProperty({ type: [CustomerSessionItemDto] })
  sessions!: CustomerSessionItemDto[];
}

export class UpdateCustomerProfileResponseDto {
  @ApiProperty({ type: SafeCustomerProjectionDto })
  customer!: SafeCustomerProjectionDto;

  @ApiPropertyOptional({ type: VerificationChallengeSummaryDto })
  pendingVerification?: VerificationChallengeSummaryDto;
}

export class CustomerAccountOverviewDto {
  @ApiProperty({ type: SafeCustomerProjectionDto })
  customer!: SafeCustomerProjectionDto;

  @ApiProperty({ type: [CustomerAddressResponseDto] })
  addresses!: CustomerAddressResponseDto[];

  @ApiProperty({ type: UpdateCustomerPreferencesDto })
  preferences!: UpdateCustomerPreferencesDto;

  @ApiProperty({ type: [CustomerSessionItemDto] })
  sessions!: CustomerSessionItemDto[];
}
