import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class AcceptedPoliciesDto {
  @ApiProperty({ example: '1.0' })
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  termsVersion!: string;

  @ApiProperty({ example: '1.0' })
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  privacyVersion!: string;
}

export class CustomerRegisterRequestDto {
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

  @ApiProperty({ example: 'amina@example.co.tz' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: '+255712345678' })
  @IsString()
  @MinLength(9)
  @MaxLength(24)
  phone!: string;

  @ApiProperty({ minLength: 15, maxLength: 128 })
  @IsString()
  @MinLength(15)
  @MaxLength(128)
  password!: string;

  @ApiProperty({ type: AcceptedPoliciesDto })
  @ValidateNested()
  @Type(() => AcceptedPoliciesDto)
  acceptedPolicies!: AcceptedPoliciesDto;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  marketingConsent?: boolean;
}

export class CustomerLoginRequestDto {
  @ApiProperty({ description: 'Normalized email address or Tanzania mobile number' })
  @IsString()
  @MinLength(3)
  @MaxLength(254)
  identifier!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class CustomerVerificationRequestDto {
  @ApiPropertyOptional({
    description: 'Optional updated destination for authenticated contact change',
  })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  destination?: string;
}

export class CustomerVerifyConfirmDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @MinLength(6)
  @MaxLength(12)
  code!: string;
}

export class CustomerPasswordForgotDto {
  @ApiProperty({ description: 'Verified email address or Tanzania mobile number' })
  @IsString()
  @MinLength(3)
  @MaxLength(254)
  identifier!: string;
}

export class CustomerPasswordResetDto {
  @ApiProperty({ minLength: 15, maxLength: 128 })
  @IsString()
  @MinLength(15)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({
    description: 'Optional explicit reset token when not submitted via HttpOnly recovery cookie',
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  resetToken?: string;
}

export class CustomerPasswordChangeDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({ minLength: 15, maxLength: 128 })
  @IsString()
  @MinLength(15)
  @MaxLength(128)
  newPassword!: string;
}

export class SafeCustomerProjectionDto {
  @ApiProperty() id!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
  @ApiProperty({ nullable: true }) email!: string | null;
  @ApiProperty({ nullable: true }) phone!: string | null;
  @ApiProperty() emailVerified!: boolean;
  @ApiProperty() phoneVerified!: boolean;
  @ApiProperty({ enum: ['pending_verification', 'active', 'suspended', 'disabled'] })
  status!: string;
  @ApiProperty() marketingConsent!: boolean;
  @ApiProperty() createdAt!: string;
}

export class VerificationChallengeSummaryDto {
  @ApiProperty({ enum: ['registration', 'email', 'phone', 'recovery'] })
  purpose!: 'registration' | 'email' | 'phone' | 'recovery';

  @ApiProperty({ enum: ['email', 'phone'] })
  channel!: 'email' | 'phone';

  @ApiProperty()
  maskedDestination!: string;

  @ApiPropertyOptional()
  expiresAt?: string;

  @ApiPropertyOptional()
  resendAt?: string;
}

export class CustomerAuthSessionEnvelopeDto {
  @ApiProperty({ type: SafeCustomerProjectionDto })
  customer!: SafeCustomerProjectionDto;

  @ApiProperty()
  expiresAt!: string;

  @ApiProperty()
  csrfToken!: string;
}

export class CustomerRegisterResponseDto {
  @ApiProperty({ enum: ['verification_required'] })
  status!: 'verification_required';

  @ApiProperty({ type: VerificationChallengeSummaryDto })
  challenge!: VerificationChallengeSummaryDto;

  @ApiProperty()
  csrfToken!: string;
}

export class CustomerVerifyConfirmResponseDto {
  @ApiProperty({ enum: ['authenticated', 'recovery_verified', 'contact_verified'] })
  outcome!: 'authenticated' | 'recovery_verified' | 'contact_verified';

  @ApiPropertyOptional({ type: CustomerAuthSessionEnvelopeDto })
  session?: CustomerAuthSessionEnvelopeDto;

  @ApiPropertyOptional()
  expiresAt?: string;

  @ApiProperty()
  csrfToken!: string;
}

export class CustomerRecoveryStatusResponseDto {
  @ApiProperty({ enum: ['verified', 'expired', 'invalid'] })
  status!: 'verified' | 'expired' | 'invalid';

  @ApiPropertyOptional()
  expiresAt?: string;
}
