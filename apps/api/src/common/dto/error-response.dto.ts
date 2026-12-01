import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { API_ERROR_CODES, type ApiErrorCode } from '../types/api-response.types.js';

export class ApiErrorDetailDto {
  @ApiPropertyOptional({ example: 'limit' })
  field?: string;

  @ApiProperty({ example: 'limit must not be greater than 100' })
  message: string;
}

export class ApiErrorResponseDto {
  @ApiProperty({ example: 400 })
  statusCode: number;

  @ApiProperty({ enum: API_ERROR_CODES, example: 'VALIDATION_ERROR' })
  code: ApiErrorCode;

  @ApiProperty({ example: 'The submitted request parameters or body failed validation.' })
  message: string;

  @ApiPropertyOptional({ type: () => [ApiErrorDetailDto] })
  details?: ApiErrorDetailDto[];

  @ApiProperty({ example: 'req_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d' })
  requestId: string;
}
