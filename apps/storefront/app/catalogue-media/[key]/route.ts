import { readMedia, uploadedMediaKey } from '@jerseytz/dev-persistence';
import {
  catalogueApiBase,
  storefrontCatalogueDirectory,
  usesCatalogueApi,
} from '../../../lib/local-catalogue';

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (usesCatalogueApi()) {
    if (!/^[a-zA-Z0-9_.-]{1,200}$/.test(key) || key.includes('..'))
      return new Response(null, { status: 404 });
    const variant = new URL(_request.url).searchParams.get('variant');
    const suffix =
      variant && ['thumb', 'card', 'detail'].includes(variant) ? '?variant=' + variant : '';
    try {
      const response = await fetch(
        `${catalogueApiBase()}/api/v1/media/public/${encodeURIComponent(key)}${suffix}`,
        {
          cache: 'no-store',
          signal: AbortSignal.timeout(6000),
        },
      );
      if (!response.ok) return new Response(null, { status: response.status });
      const headers = new Headers();
      for (const name of [
        'content-type',
        'cache-control',
        'content-security-policy',
        'content-disposition',
        'x-content-type-options',
      ]) {
        const value = response.headers.get(name);
        if (value) headers.set(name, value);
      }
      return new Response(response.body, { headers });
    } catch {
      return new Response(null, { status: 503 });
    }
  }
  if (process.env.NODE_ENV !== 'development' || !uploadedMediaKey.test(key)) {
    return new Response(null, { status: 404 });
  }
  return (
    (await readMedia(storefrontCatalogueDirectory(), key)) ?? new Response(null, { status: 404 })
  );
}
