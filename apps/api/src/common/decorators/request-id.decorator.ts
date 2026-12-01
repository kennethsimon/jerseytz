import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { CorrelatedRequest } from '../middleware/request-correlation.middleware.js';
import { resolveSafeRequestId, REQUEST_ID_HEADER } from '../utils/request-id.util.js';

export const RequestId = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest<CorrelatedRequest>();
  return req.requestId ?? resolveSafeRequestId(req.headers?.[REQUEST_ID_HEADER]);
});
