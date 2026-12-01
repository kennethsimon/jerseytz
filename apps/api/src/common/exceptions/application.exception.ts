import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiErrorCode, ApiErrorDetail } from '../types/api-response.types.js';

export class ApplicationException extends HttpException {
  readonly code: ApiErrorCode;
  readonly details?: ApiErrorDetail[];

  constructor(options: {
    statusCode: HttpStatus;
    code: ApiErrorCode;
    message: string;
    details?: ApiErrorDetail[];
  }) {
    super(
      {
        statusCode: options.statusCode,
        code: options.code,
        message: options.message,
        details: options.details,
      },
      options.statusCode,
    );
    this.code = options.code;
    this.details = options.details;
  }
}
