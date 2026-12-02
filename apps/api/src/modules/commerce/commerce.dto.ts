import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class PrintingDto {
  @ApiProperty({ enum: ['custom', 'player'] }) @IsIn(['custom', 'player']) mode!:
    'custom' | 'player';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(50) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(3) number?: string;
}

export class CartQuantityDto {
  @ApiProperty({ minimum: 1, maximum: 10 }) @IsInt() @Min(1) @Max(10) quantity!: number;
}

export class AddCartItemDto extends CartQuantityDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(80) variantId!: string;
  @ApiPropertyOptional({ type: PrintingDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PrintingDto)
  printing?: PrintingDto;
}

export class WishlistItemDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(80) productId!: string;
}

export class DestinationDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(120) region!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(120) district!: string;
  @ApiProperty() @IsString() @MaxLength(120) ward!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(240) street!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) instructions?: string;
}

export class ContactDto {
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(150) name!: string;
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty() @Matches(/^(?:\+255|0)[67][0-9]{8}$/) phone!: string;
}

export class VersionDto {
  @ApiProperty() @IsInt() @Min(0) @Max(2147483647) version!: number;
}

export class CheckoutQuoteDto extends VersionDto {
  @ApiPropertyOptional({ type: DestinationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DestinationDto)
  destination?: DestinationDto;
  @ApiPropertyOptional() @IsOptional() @IsUUID() rateId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) pickupId?: string;
}

export class ConfirmCheckoutDto extends VersionDto {
  @ApiProperty({ type: ContactDto }) @ValidateNested() @Type(() => ContactDto) contact!: ContactDto;
}

export class CreateRateDto {
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(120) name!: string;
  @ApiProperty() @IsString() @MaxLength(120) region!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) district?: string;
  @ApiProperty() @IsInt() @Min(0) @Max(10000000) amountTzs!: number;
}

export class UpdateCartItemDto extends CartQuantityDto {
  @ApiPropertyOptional({ type: PrintingDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => PrintingDto)
  printing?: PrintingDto | null;
}

export class DraftOrderDto {
  @ApiProperty({ enum: ['whatsapp', 'instagram', 'phone', 'walk_in', 'other'] })
  @IsIn(['whatsapp', 'instagram', 'phone', 'walk_in', 'other'])
  source!: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID() customerId?: string;

  @ApiProperty({ type: ContactDto })
  @ValidateNested()
  @Type(() => ContactDto)
  contact!: ContactDto;

  @ApiProperty({ type: [AddCartItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => AddCartItemDto)
  items!: AddCartItemDto[];

  @ApiProperty({ type: CheckoutQuoteDto })
  @ValidateNested()
  @Type(() => CheckoutQuoteDto)
  selection!: CheckoutQuoteDto;
}
