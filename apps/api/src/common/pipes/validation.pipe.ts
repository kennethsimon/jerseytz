import { HttpStatus, ValidationPipe, type ValidationError } from '@nestjs/common';
import { ApplicationException } from '../exceptions/application.exception.js';
import type { ApiErrorDetail } from '../types/api-response.types.js';

function flattenValidationErrors(errors: ValidationError[], parentPath = ''): ApiErrorDetail[] {
  const details: ApiErrorDetail[] = [];

  for (const err of errors) {
    const fieldPath = parentPath ? `${parentPath}.${err.property}` : err.property;
    if (err.constraints) {
      for (const message of Object.values(err.constraints)) {
        details.push({ field: fieldPath, message });
      }
    }
    if (err.children && err.children.length > 0) {
      details.push(...flattenValidationErrors(err.children, fieldPath));
    }
  }

  return details;
}

export function createGlobalValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
    transform: true,
    transformOptions: {
      enableImplicitConversion: false,
    },
    validationError: {
      target: false,
      value: false,
    },
    exceptionFactory: (errors: ValidationError[]) => {
      const details = flattenValidationErrors(errors);
      return new ApplicationException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'The submitted information is invalid.',
        details,
      });
    },
  });
}
