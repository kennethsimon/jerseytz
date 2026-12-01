import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import type { Response } from 'express';

/**
 * Lightweight request timing interceptor recording server processing latency
 * without introducing external APM agents prematurely.
 */
@Injectable()
export class RequestTimingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const startNs = process.hrtime.bigint();
    const res = context.switchToHttp().getResponse<Response>();

    return next.handle().pipe(
      tap({
        next: () => {
          if (!res.headersSent) {
            const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
            res.setHeader('Server-Timing', `app;dur=${elapsedMs.toFixed(2)}`);
          }
        },
      }),
    );
  }
}
