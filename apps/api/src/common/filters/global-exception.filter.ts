import {
  Catch,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Response } from 'express';
import { ApplicationException } from '../exceptions/application.exception.js';
import type { CorrelatedRequest } from '../middleware/request-correlation.middleware.js';
import type {
  ApiErrorCode,
  ApiErrorDetail,
  ApiErrorEnvelope,
} from '../types/api-response.types.js';
import { classifyPrismaError } from '../utils/prisma-error.util.js';
import {
  REQUEST_ID_HEADER,
  REQUEST_ID_RESPONSE_HEADER,
  resolveSafeRequestId,
} from '../utils/request-id.util.js';

function mapStatusToErrorCode(status: number): ApiErrorCode {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return 'BAD_REQUEST';
    case HttpStatus.UNAUTHORIZED:
      return 'UNAUTHORIZED';
    case HttpStatus.FORBIDDEN:
      return 'FORBIDDEN';
    case HttpStatus.NOT_FOUND:
      return 'NOT_FOUND';
    case HttpStatus.METHOD_NOT_ALLOWED:
      return 'METHOD_NOT_ALLOWED';
    case HttpStatus.CONFLICT:
      return 'CONFLICT';
    case HttpStatus.PAYLOAD_TOO_LARGE:
      return 'PAYLOAD_TOO_LARGE';
    case HttpStatus.UNSUPPORTED_MEDIA_TYPE:
      return 'UNSUPPORTED_MEDIA_TYPE';
    case HttpStatus.TOO_MANY_REQUESTS:
      return 'RATE_LIMIT_EXCEEDED';
    case HttpStatus.SERVICE_UNAVAILABLE:
      return 'DEPENDENCY_UNAVAILABLE';
    default:
      return 'INTERNAL_SERVER_ERROR';
  }
}

function isBodyParserSyntaxError(exception: unknown): boolean {
  if (!(exception instanceof SyntaxError)) return false;
  const candidate = exception as SyntaxError & { status?: number; type?: string };
  return candidate.status === 400 || candidate.type === 'entity.parse.failed';
}

function isPayloadTooLargeError(exception: unknown): boolean {
  if (!exception || typeof exception !== 'object') return false;
  const candidate = exception as { status?: number; type?: string };
  return candidate.status === 413 || candidate.type === 'entity.too.large';
}

@Injectable()
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<CorrelatedRequest>();
    const res = ctx.getResponse<Response>();

    const requestId = req.requestId ?? resolveSafeRequestId(req.headers?.[REQUEST_ID_HEADER]);
    res.setHeader(REQUEST_ID_RESPONSE_HEADER, requestId);

    // Preserve Terminus readiness HTTP 503 structured health payload on /health* endpoints
    const reqPath = req.originalUrl || req.url || '';
    if (
      exception instanceof HttpException &&
      exception.getStatus() === HttpStatus.SERVICE_UNAVAILABLE &&
      reqPath.includes('/health')
    ) {
      const rawBody = exception.getResponse();
      if (rawBody && typeof rawBody === 'object' && 'status' in rawBody) {
        res.status(HttpStatus.SERVICE_UNAVAILABLE).json({
          ...(rawBody as Record<string, unknown>),
          requestId,
        });
        return;
      }
    }

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ApiErrorCode = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected internal error occurred.';
    let details: ApiErrorDetail[] | undefined;

    if (exception instanceof ApplicationException) {
      statusCode = exception.getStatus();
      code = exception.code;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof ThrottlerException) {
      statusCode = HttpStatus.TOO_MANY_REQUESTS;
      code = 'RATE_LIMIT_EXCEEDED';
      message = 'Too many requests. Please wait before retrying.';
    } else if (isPayloadTooLargeError(exception)) {
      statusCode = HttpStatus.PAYLOAD_TOO_LARGE;
      code = 'PAYLOAD_TOO_LARGE';
      message = 'Request payload exceeds the maximum permitted size.';
    } else if (isBodyParserSyntaxError(exception)) {
      statusCode = HttpStatus.BAD_REQUEST;
      code = 'BAD_REQUEST';
      message = 'Malformed JSON in request body.';
    } else if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      code = mapStatusToErrorCode(statusCode);
      const responseBody = exception.getResponse();

      if (typeof responseBody === 'string') {
        message = statusCode >= 500 ? 'Service unavailable.' : responseBody;
      } else if (responseBody && typeof responseBody === 'object') {
        const bodyObj = responseBody as Record<string, unknown>;
        if (typeof bodyObj.code === 'string') {
          code = bodyObj.code as ApiErrorCode;
        }
        if (typeof bodyObj.message === 'string' && statusCode < 500) {
          message = bodyObj.message;
        } else if (Array.isArray(bodyObj.message) && statusCode < 500) {
          code = 'VALIDATION_ERROR';
          message = 'The submitted information is invalid.';
          details = bodyObj.message.map(item => ({ message: String(item) }));
        } else if (statusCode === HttpStatus.NOT_FOUND) {
          message = 'The requested endpoint or resource does not exist.';
        } else if (statusCode >= 500) {
          message =
            statusCode === HttpStatus.SERVICE_UNAVAILABLE
              ? 'Service temporarily unavailable.'
              : 'An unexpected internal error occurred.';
        }
      }
    } else {
      const classifiedDb = classifyPrismaError(exception);
      if (classifiedDb) {
        statusCode = classifiedDb.statusCode;
        code = classifiedDb.code;
        message = classifiedDb.publicMessage;
      }
    }

    if (statusCode >= 500) {
      this.logger.error(
        {
          requestId,
          method: req.method,
          path: reqPath,
          statusCode,
          errorCode: code,
          errorName: exception instanceof Error ? exception.name : 'UnknownError',
        },
        exception instanceof Error ? exception.message : 'Unhandled internal exception',
      );
    } else if (statusCode >= 400 && statusCode !== HttpStatus.NOT_FOUND) {
      this.logger.warn({
        requestId,
        method: req.method,
        path: reqPath,
        statusCode,
        errorCode: code,
      });
    }

    const envelope: ApiErrorEnvelope = {
      statusCode,
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
      requestId,
    };

    res.status(statusCode).json(envelope);
  }
}
