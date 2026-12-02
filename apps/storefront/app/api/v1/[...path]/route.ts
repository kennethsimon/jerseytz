import { isSameOriginRequest } from '@jerseytz/config';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function resolveUpstreamApiBase(): string {
  return (
    process.env.INTERNAL_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    'http://127.0.0.1:3002'
  ).replace(/\/+$/, '');
}

async function proxyToNestApi(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  if (MUTATING_METHODS.has(request.method.toUpperCase()) && !isSameOriginRequest(request)) {
    return Response.json(
      {
        statusCode: 403,
        code: 'CSRF_ORIGIN_REJECTED',
        message: 'Cross-origin request rejected.',
      },
      { status: 403 },
    );
  }

  const { path } = await context.params;
  const incomingUrl = new URL(request.url);
  const upstreamUrl = `${resolveUpstreamApiBase()}/api/v1/${path.map(encodeURIComponent).join('/')}${incomingUrl.search}`;

  const forwardedHeaders = new Headers();
  const passthroughHeaders = [
    'accept',
    'content-type',
    'cookie',
    'user-agent',
    'x-csrf-token',
    'idempotency-key',
    'x-request-id',
    'x-forwarded-for',
  ];
  for (const key of passthroughHeaders) {
    const val = request.headers.get(key);
    if (val) forwardedHeaders.set(key, val);
  }

  // Forward the storefront origin so NestJS CORS/Origin validation recognizes the same-origin caller
  const incomingOrigin = request.headers.get('origin') || incomingUrl.origin;
  forwardedHeaders.set('origin', incomingOrigin);

  let bodyBuffer: ArrayBuffer | undefined;
  if (!['GET', 'HEAD'].includes(request.method.toUpperCase())) {
    bodyBuffer = await request.arrayBuffer();
  }

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method: request.method,
      headers: forwardedHeaders,
      body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });

    const responseHeaders = new Headers();
    const contentType = upstreamRes.headers.get('content-type');
    if (contentType) responseHeaders.set('content-type', contentType);
    const requestId = upstreamRes.headers.get('x-request-id');
    if (requestId) responseHeaders.set('x-request-id', requestId);
    const retryAfter = upstreamRes.headers.get('retry-after');
    if (retryAfter) responseHeaders.set('retry-after', retryAfter);
    responseHeaders.set('cache-control', 'no-store');

    const setCookies =
      typeof upstreamRes.headers.getSetCookie === 'function'
        ? upstreamRes.headers.getSetCookie()
        : [];
    for (const rawCookie of setCookies) {
      // Enforce host-only cookies on the storefront origin by stripping any Domain attribute
      const hostOnlyCookie = rawCookie.replace(/;\s*Domain=[^;]*/gi, '');
      responseHeaders.append('set-cookie', hostOnlyCookie);
    }

    if (upstreamRes.status === 204) {
      return new Response(null, { status: 204, headers: responseHeaders });
    }

    const payload = await upstreamRes.arrayBuffer();
    return new Response(payload, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  } catch {
    return Response.json(
      {
        statusCode: 503,
        code: 'DEPENDENCY_UNAVAILABLE',
        message: 'Customer authentication service is temporarily unavailable.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

export const GET = proxyToNestApi;
export const POST = proxyToNestApi;
export const PUT = proxyToNestApi;
export const PATCH = proxyToNestApi;
export const DELETE = proxyToNestApi;
