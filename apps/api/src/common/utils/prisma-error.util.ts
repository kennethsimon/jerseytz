import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ApiErrorCode } from '../types/api-response.types.js';

export interface ClassifiedDatabaseError {
  statusCode: HttpStatus;
  code: ApiErrorCode;
  publicMessage: string;
  prismaCode?: string;
}

const TRANSIENT_CONNECTION_CODES = new Set(['P1000', 'P1001', 'P1002', 'P1008', 'P1011', 'P1017']);

/**
 * Classifies Prisma client and engine errors into safe, machine-readable HTTP error metadata.
 * Never leaks SQL queries, table names, constraint names, hostnames, or credentials.
 */
export function classifyPrismaError(error: unknown): ClassifiedDatabaseError | null {
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return {
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      code: 'DATABASE_UNAVAILABLE',
      publicMessage: 'The database service is temporarily unavailable.',
      prismaCode: error.errorCode,
    };
  }

  if (error instanceof Prisma.PrismaClientRustPanicError) {
    return {
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      code: 'DATABASE_UNAVAILABLE',
      publicMessage: 'A database engine failure occurred. Please retry shortly.',
    };
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (TRANSIENT_CONNECTION_CODES.has(error.code)) {
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: 'DATABASE_UNAVAILABLE',
        publicMessage: 'The database service is temporarily unavailable.',
        prismaCode: error.code,
      };
    }

    switch (error.code) {
      case 'P2002':
        return {
          statusCode: HttpStatus.CONFLICT,
          code: 'CONFLICT',
          publicMessage: 'A record with the provided unique identifier already exists.',
          prismaCode: error.code,
        };
      case 'P2003':
      case 'P2014':
        return {
          statusCode: HttpStatus.CONFLICT,
          code: 'CONFLICT',
          publicMessage: 'The requested operation violates a related record constraint.',
          prismaCode: error.code,
        };
      case 'P2025':
        return {
          statusCode: HttpStatus.NOT_FOUND,
          code: 'NOT_FOUND',
          publicMessage: 'The requested resource was not found.',
          prismaCode: error.code,
        };
      case 'P2000':
        return {
          statusCode: HttpStatus.BAD_REQUEST,
          code: 'VALIDATION_ERROR',
          publicMessage: 'One or more field values exceed maximum allowed length.',
          prismaCode: error.code,
        };
      case 'P2034':
        return {
          statusCode: HttpStatus.CONFLICT,
          code: 'CONFLICT',
          publicMessage: 'A concurrent update conflict occurred. Please retry the operation.',
          prismaCode: error.code,
        };
      default:
        return {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          code: 'INTERNAL_SERVER_ERROR',
          publicMessage: 'An unexpected data persistence error occurred.',
          prismaCode: error.code,
        };
    }
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return {
      statusCode: HttpStatus.BAD_REQUEST,
      code: 'BAD_REQUEST',
      publicMessage: 'Invalid request parameters.',
    };
  }

  return null;
}
