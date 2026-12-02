import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiErrorCode, ApiErrorDetail } from '../types/api-response.types.js';

export class ApplicationException extends HttpException {
  readonly code: ApiErrorCode;
  readonly details?: ApiErrorDetail[];

  constructor(
    options: (
      { statusCode: HttpStatus; status?: never } | { status: HttpStatus; statusCode?: never }
    ) & {
      code: ApiErrorCode;
      message: string;
      details?: ApiErrorDetail[];
    },
  ) {
    const resolvedStatus = options.statusCode ?? options.status;
    super(
      {
        statusCode: resolvedStatus,
        code: options.code,
        message: options.message,
        details: options.details,
      },
      resolvedStatus,
    );
    this.code = options.code;
    this.details = options.details;
  }
}
