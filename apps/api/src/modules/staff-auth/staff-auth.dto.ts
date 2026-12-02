import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class StaffLoginRequestDto {
  @ApiProperty({ example: 'owner@jerseytz.co.tz' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class StaffMfaConfirmDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @MinLength(6)
  @MaxLength(10)
  code!: string;
}

export class StaffMfaRecoveryDto {
  @ApiProperty({ example: 'ABCD-EFGH-JKLM' })
  @IsString()
  @MinLength(8)
  @MaxLength(32)
  recoveryCode!: string;
}

export class StaffPasswordChangeDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({ minLength: 15, maxLength: 128 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  newPassword!: string;
}

export class ValidateStaffInvitationDto {
  @ApiProperty()
  @IsString()
  @MinLength(16)
  @MaxLength(128)
  token!: string;
}

export class AcceptStaffInvitationDto {
  @ApiProperty()
  @IsString()
  @MinLength(16)
  @MaxLength(128)
  token!: string;

  @ApiProperty({ minLength: 15, maxLength: 128 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  lastName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;
}

export class AuthenticatedStaffIdentityDto {
  @ApiProperty() id!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ nullable: true }) phone!: string | null;
  @ApiProperty() jobTitle!: string;
  @ApiProperty() department!: string;
  @ApiProperty() status!: string;
  @ApiProperty() isOwner!: boolean;
  @ApiProperty() mfaEnrolled!: boolean;
  @ApiProperty() primaryRoleId!: string;
  @ApiProperty() primaryRoleName!: string;
  @ApiProperty({ type: [String] }) additionalRoleIds!: string[];
  @ApiProperty({ type: [String] }) permissions!: string[];
  @ApiProperty({ enum: ['all', 'selected', 'none'] }) locationScopeMode!: string;
  @ApiProperty({ type: [String] }) assignedLocationCodes!: string[];
  @ApiProperty() primaryLocationCode!: string;
}

export class StaffLoginResponseDto {
  @ApiProperty({
    enum: ['authenticated', 'mfa_enrollment_required', 'mfa_challenge_required'],
  })
  status!: 'authenticated' | 'mfa_enrollment_required' | 'mfa_challenge_required';

  @ApiPropertyOptional({ type: AuthenticatedStaffIdentityDto })
  staff?: AuthenticatedStaffIdentityDto;

  @ApiPropertyOptional()
  preauthStaff?: {
    id: string;
    fullName: string;
    email: string;
    mfaEnrolled: boolean;
  };

  @ApiProperty()
  expiresAt!: string;

  @ApiProperty()
  csrfToken!: string;
}

export class StaffMfaEnrollSetupResponseDto {
  @ApiProperty() qrCodeDataUrl!: string;
  @ApiProperty() manualSetupKey!: string;
  @ApiProperty() otpauthUri!: string;
  @ApiProperty() issuer!: string;
  @ApiProperty() accountName!: string;
}

export class StaffMfaConfirmResponseDto {
  @ApiProperty({ enum: ['authenticated'] })
  status!: 'authenticated';

  @ApiProperty({ type: [String], description: 'Displayed only once at enrollment' })
  recoveryCodes!: string[];

  @ApiProperty({ type: AuthenticatedStaffIdentityDto })
  staff!: AuthenticatedStaffIdentityDto;

  @ApiProperty()
  expiresAt!: string;

  @ApiProperty()
  csrfToken!: string;
}
