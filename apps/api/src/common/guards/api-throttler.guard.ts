import { Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import type { Request } from 'express';

/**
 * Custom ThrottlerGuard deriving the client tracker strictly from `req.ip`.
 * Because Express only populates `req.ip` from `X-Forwarded-For` when `trust proxy`
 * is explicitly configured in `security.config.ts`, untrusted clients cannot bypass
 * rate limits by spoofing `X-Forwarded-For` headers.
 */
@Injectable()
export class ApiThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    @Inject(Reflector) reflector: Reflector,
  ) {
    super(options, storageService, reflector);
  }

  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    const expressReq = req as unknown as Request;
    return expressReq.ip || expressReq.socket?.remoteAddress || 'unknown-client';
  }
}
