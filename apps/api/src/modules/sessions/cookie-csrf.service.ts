import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import { SECURITY_CONFIG_KEY, type SecurityRuntimeConfig } from '../../config/security.config.js';
import { IdentityCryptoService } from './crypto.service.js';

export const COOKIE_NAMES = {
  customerSession: 'jtz_cust_sid',
  customerChallenge: 'jtz_cust_chal',
  customerRecovery: 'jtz_cust_rec',
  customerCsrf: 'jtz_cust_csrf',
  staffSession: 'jtz_staff_sid',
  staffPreauth: 'jtz_staff_preauth',
  staffCsrf: 'jtz_staff_csrf',
} as const;

export const CSRF_HEADER_NAME = 'x-csrf-token';

const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const pair of cookieHeader.split(';')) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = pair.slice(0, eqIndex).trim();
    const rawVal = pair.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export function describeUserAgentDevice(userAgent: string | undefined): string {
  if (!userAgent) return 'Web browser';
  const ua = userAgent.slice(0, 512);
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua) && !/Chromium/i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /iPhone|iPad|iOS/i.test(ua)
    ? 'iOS'
    : /Android/i.test(ua)
      ? 'Android'
      : /Mac OS X|Macintosh/i.test(ua)
        ? 'macOS'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Device';
  return `${browser} on ${os}`;
}

@Injectable()
export class CookieCsrfService {
  private readonly isSecureCookie: boolean;
  private readonly allowedOrigins: Set<string>;

  constructor(
    @Inject(ConfigService) private readonly configService: ConfigService,
    @Inject(IdentityCryptoService) private readonly crypto: IdentityCryptoService,
  ) {
    const security = this.configService.getOrThrow<SecurityRuntimeConfig>(SECURITY_CONFIG_KEY);
    this.isSecureCookie = security.stage === 'production' || security.stage === 'staging';
    this.allowedOrigins = new Set(security.corsAllowedOrigins);
  }

  readCookies(req: Request): Record<string, string> {
    return parseCookieHeader(req.headers.cookie);
  }

  readCookie(req: Request, name: string): string | undefined {
    const value = this.readCookies(req)[name]?.trim();
    return value ? value : undefined;
  }

  private appendSetCookie(res: Response, serializedCookie: string): void {
    const existing = res.getHeader('Set-Cookie');
    if (!existing) {
      res.setHeader('Set-Cookie', [serializedCookie]);
    } else if (Array.isArray(existing)) {
      res.setHeader('Set-Cookie', [...existing.map(String), serializedCookie]);
    } else {
      res.setHeader('Set-Cookie', [String(existing), serializedCookie]);
    }
  }

  private formatCookie(params: {
    name: string;
    value: string;
    maxAgeSeconds: number;
    httpOnly: boolean;
    sameSite: 'Lax' | 'Strict';
    path?: string;
  }): string {
    const expires = new Date(Date.now() + params.maxAgeSeconds * 1000).toUTCString();
    const parts = [
      `${params.name}=${encodeURIComponent(params.value)}`,
      `Path=${params.path ?? '/'}`,
      `Max-Age=${Math.max(0, Math.floor(params.maxAgeSeconds))}`,
      `Expires=${expires}`,
      `SameSite=${params.sameSite}`,
    ];
    if (params.httpOnly) parts.push('HttpOnly');
    if (this.isSecureCookie) parts.push('Secure');
    return parts.join('; ');
  }

  setCustomerSessionCookies(
    res: Response,
    params: { rawToken: string; csrfToken: string; expiresAt: Date },
  ): void {
    const maxAgeSeconds = Math.max(1, Math.floor((params.expiresAt.getTime() - Date.now()) / 1000));
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.customerSession,
        value: params.rawToken,
        maxAgeSeconds,
        httpOnly: true,
        sameSite: 'Lax',
      }),
    );
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.customerCsrf,
        value: params.csrfToken,
        maxAgeSeconds,
        httpOnly: false,
        sameSite: 'Lax',
      }),
    );
  }

  clearCustomerSessionCookies(res: Response): void {
    for (const name of [
      COOKIE_NAMES.customerSession,
      COOKIE_NAMES.customerCsrf,
      COOKIE_NAMES.customerChallenge,
      COOKIE_NAMES.customerRecovery,
    ]) {
      this.appendSetCookie(
        res,
        this.formatCookie({
          name,
          value: '',
          maxAgeSeconds: 0,
          httpOnly: name !== COOKIE_NAMES.customerCsrf,
          sameSite: 'Lax',
        }),
      );
    }
  }

  setCustomerChallengeCookie(
    res: Response,
    params: { bindingToken: string; csrfToken: string; maxAgeSeconds?: number },
  ): void {
    const maxAge = params.maxAgeSeconds ?? 900;
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.customerChallenge,
        value: params.bindingToken,
        maxAgeSeconds: maxAge,
        httpOnly: true,
        sameSite: 'Lax',
      }),
    );
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.customerCsrf,
        value: params.csrfToken,
        maxAgeSeconds: maxAge,
        httpOnly: false,
        sameSite: 'Lax',
      }),
    );
  }

  clearCustomerChallengeCookie(res: Response): void {
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.customerChallenge,
        value: '',
        maxAgeSeconds: 0,
        httpOnly: true,
        sameSite: 'Lax',
      }),
    );
  }

  setCustomerRecoveryCookie(
    res: Response,
    params: { resetToken: string; csrfToken: string; maxAgeSeconds?: number },
  ): void {
    const maxAge = params.maxAgeSeconds ?? 900;
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.customerRecovery,
        value: params.resetToken,
        maxAgeSeconds: maxAge,
        httpOnly: true,
        sameSite: 'Lax',
      }),
    );
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.customerCsrf,
        value: params.csrfToken,
        maxAgeSeconds: maxAge,
        httpOnly: false,
        sameSite: 'Lax',
      }),
    );
  }

  clearCustomerRecoveryCookie(res: Response): void {
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.customerRecovery,
        value: '',
        maxAgeSeconds: 0,
        httpOnly: true,
        sameSite: 'Lax',
      }),
    );
  }

  setStaffPreauthCookies(
    res: Response,
    params: { rawToken: string; csrfToken: string; expiresAt: Date },
  ): void {
    const maxAgeSeconds = Math.max(1, Math.floor((params.expiresAt.getTime() - Date.now()) / 1000));
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.staffPreauth,
        value: params.rawToken,
        maxAgeSeconds,
        httpOnly: true,
        sameSite: 'Strict',
      }),
    );
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.staffCsrf,
        value: params.csrfToken,
        maxAgeSeconds,
        httpOnly: false,
        sameSite: 'Strict',
      }),
    );
  }

  setStaffSessionCookies(
    res: Response,
    params: { rawToken: string; csrfToken: string; expiresAt: Date },
  ): void {
    const maxAgeSeconds = Math.max(1, Math.floor((params.expiresAt.getTime() - Date.now()) / 1000));
    // Clear any preauth cookie on elevation to full session (prevents session fixation)
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.staffPreauth,
        value: '',
        maxAgeSeconds: 0,
        httpOnly: true,
        sameSite: 'Strict',
      }),
    );
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.staffSession,
        value: params.rawToken,
        maxAgeSeconds,
        httpOnly: true,
        sameSite: 'Strict',
      }),
    );
    this.appendSetCookie(
      res,
      this.formatCookie({
        name: COOKIE_NAMES.staffCsrf,
        value: params.csrfToken,
        maxAgeSeconds,
        httpOnly: false,
        sameSite: 'Strict',
      }),
    );
  }

  clearStaffSessionCookies(res: Response): void {
    for (const name of [
      COOKIE_NAMES.staffSession,
      COOKIE_NAMES.staffPreauth,
      COOKIE_NAMES.staffCsrf,
    ]) {
      this.appendSetCookie(
        res,
        this.formatCookie({
          name,
          value: '',
          maxAgeSeconds: 0,
          httpOnly: name !== COOKIE_NAMES.staffCsrf,
          sameSite: 'Strict',
        }),
      );
    }
  }

  /**
   * Enforces Origin validation across all mutating endpoints and verifies session-bound
   * or double-submit CSRF tokens whenever cookie-based credentials are used.
   */
  assertOriginAllowed(req: Request): void {
    if (SAFE_HTTP_METHODS.has(req.method.toUpperCase())) return;
    const originHeader = req.headers.origin;
    if (!originHeader) return;

    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(originHeader);
    } catch {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'CSRF_ORIGIN_REJECTED',
        message: 'Cross-origin request rejected.',
      });
    }

    if (this.allowedOrigins.has(parsedOrigin.origin)) {
      return;
    }

    // Also allow exact host match when accessed via same-origin local/test port
    const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
    const hostStr = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
    if (hostStr && parsedOrigin.host === hostStr.trim()) {
      return;
    }

    throw new ApplicationException({
      status: HttpStatus.FORBIDDEN,
      code: 'CSRF_ORIGIN_REJECTED',
      message: 'Cross-origin request rejected.',
    });
  }

  assertSessionCsrfValid(req: Request, expectedCsrfSecret: string): void {
    if (SAFE_HTTP_METHODS.has(req.method.toUpperCase())) return;
    this.assertOriginAllowed(req);

    const headerVal = req.headers[CSRF_HEADER_NAME];
    const supplied = (Array.isArray(headerVal) ? headerVal[0] : headerVal)?.trim() ?? '';
    if (!supplied || !this.crypto.verifyStringConstantTime(expectedCsrfSecret, supplied)) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'CSRF_TOKEN_INVALID',
        message: 'Missing or invalid CSRF security token.',
      });
    }
  }

  assertDoubleSubmitCsrfValid(req: Request, csrfCookieName: string): void {
    if (SAFE_HTTP_METHODS.has(req.method.toUpperCase())) return;
    this.assertOriginAllowed(req);

    const cookieVal = this.readCookie(req, csrfCookieName) ?? '';
    const headerRaw = req.headers[CSRF_HEADER_NAME];
    const headerVal = (Array.isArray(headerRaw) ? headerRaw[0] : headerRaw)?.trim() ?? '';
    if (!cookieVal || !headerVal || !this.crypto.verifyStringConstantTime(cookieVal, headerVal)) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'CSRF_TOKEN_INVALID',
        message: 'Missing or invalid CSRF security token.',
      });
    }
  }
}
