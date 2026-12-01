import { parseOptionalOriginUrl } from './env.ts';

export type SecurityHeaderEntry = { key: string; value: string };

export function buildBaselineSecurityHeaders(options: {
  app: 'storefront' | 'admin';
  isProduction?: boolean;
  posthogHost?: string;
}): SecurityHeaderEntry[] {
  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  const posthogOrigin = parseOptionalOriginUrl(
    options.posthogHost ?? process.env.NEXT_PUBLIC_POSTHOG_HOST,
    'NEXT_PUBLIC_POSTHOG_HOST',
  );

  const connectSources = [
    "'self'",
    ...(posthogOrigin ? [posthogOrigin] : []),
    ...(!isProd ? ['ws:', 'wss:'] : []),
  ];

  // Enforced frame, base-uri, form-action, and plugin restrictions (safe with Next.js App Router hydration)
  const enforcedCsp = [
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');

  // Full resource policy in Report-Only mode until nonce middleware is paired with the NestJS backend in Phase 12.9
  const reportOnlyCsp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${!isProd ? " 'unsafe-eval'" : ''}${posthogOrigin ? ` ${posthogOrigin}` : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connectSources.join(' ')}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');

  const headers: SecurityHeaderEntry[] = [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    {
      key: 'Referrer-Policy',
      value: options.app === 'admin' ? 'same-origin' : 'strict-origin-when-cross-origin',
    },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    },
    { key: 'Content-Security-Policy', value: enforcedCsp },
    { key: 'Content-Security-Policy-Report-Only', value: reportOnlyCsp },
  ];

  if (isProd) {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=63072000; includeSubDomains; preload',
    });
  }

  return headers;
}

/**
 * Validates that a mutating HTTP request originates from the same origin as the target server,
 * handling Next.js 16 dev-server `localhost` vs `127.0.0.1` URL normalization safely by verifying
 * either exact `request.url` origin match or exact `Host` + protocol match.
 */
export function isSameOriginRequest(request: Pick<Request, 'url' | 'headers'>): boolean {
  const originHeader = request.headers.get('origin');
  if (!originHeader) return false;
  try {
    const originUrl = new URL(originHeader);
    const reqUrl = new URL(request.url);
    if (originUrl.origin === reqUrl.origin) {
      return true;
    }
    const hostHeader = request.headers.get('host')?.trim();
    if (hostHeader && originUrl.protocol === reqUrl.protocol && originUrl.host === hostHeader) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
