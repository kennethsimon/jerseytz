import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import {
  REQUEST_ID_HEADER,
  REQUEST_ID_RESPONSE_HEADER,
  resolveSafeRequestId,
} from '../utils/request-id.util.js';

export interface CorrelatedRequest extends Request {
  requestId?: string;
  correlationId?: string;
}

export type RequestWithCorrelation = CorrelatedRequest;

@Injectable()
export class RequestCorrelationMiddleware implements NestMiddleware {
  use(req: CorrelatedRequest, res: Response, next: NextFunction): void {
    const requestId = resolveSafeRequestId(req.headers[REQUEST_ID_HEADER]);
    req.requestId = requestId;
    req.correlationId = requestId;
    (req as unknown as { id: string }).id = requestId;
    req.headers[REQUEST_ID_HEADER] = requestId;
    res.setHeader(REQUEST_ID_RESPONSE_HEADER, requestId);
    next();
  }
}
