import assert from 'node:assert/strict';
import { test } from 'node:test';

const storefront = process.env.STOREFRONT_TEST_URL ?? 'http://127.0.0.1:3000';
const mode = (process.env.STOREFRONT_TEST_MODE ?? 'production').trim().toLowerCase();

function extractCandidateUrls(html, baseOrigin) {
  const urls = [];
  for (const [, rawSrc] of html.matchAll(/<img\b[^>]*\ssrc="([^"]+)"/g)) {
    urls.push(new URL(rawSrc.replaceAll('&amp;', '&'), baseOrigin));
  }
  return urls;
}

function matchesExpectedPhoto(url, name, envMode) {
  const optimizedOriginal = url.searchParams.get('url') ?? '';
  const pathname = url.pathname;

  const isBundledStaticMedia =
    (optimizedOriginal.startsWith(`/_next/static/media/${name}.`) &&
      optimizedOriginal.endsWith('.webp')) ||
    (pathname.startsWith(`/_next/static/media/${name}.`) && pathname.endsWith('.webp'));

  const staticPublicPaths = [
    `/images/collections/${name}.webp`,
    `/images/storefront/${name}.webp`,
    `/images/campaign/${name}.webp`,
  ];
  const isStaticPublicMedia = staticPublicPaths.some(
    expected => optimizedOriginal === expected || pathname === expected,
  );

  if (envMode === 'production') {
    // Production builds must never depend on /catalogue-media/* dev persistence routes;
    // they serve either Next.js bundled static media or static public/images/* WebP assets.
    if (pathname.startsWith('/catalogue-media/') || optimizedOriginal.startsWith('/catalogue-media/')) {
      return false;
    }
    return isBundledStaticMedia || isStaticPublicMedia;
  }

  // Development mode renders published CMS paths, static public overrides, or bundled static media.
  return isBundledStaticMedia || isStaticPublicMedia;
}

test(`storefront (${mode} mode) renders and serves every required collection and campaign photo`, async () => {
  assert.ok(
    mode === 'production' || mode === 'development',
    `Unsupported STOREFRONT_TEST_MODE="${mode}". Expected "production" or "development".`,
  );

  const page = await fetch(storefront);
  assert.equal(page.status, 200, 'Expected homepage HTTP 200');
  const html = await page.text();
  const sources = extractCandidateUrls(html, storefront);
  assert.ok(sources.length > 0, 'Expected rendered <img> elements on homepage');

  for (const name of ['clubs', 'national', 'retro', 'lifestyle', 'promo']) {
    const image = sources.find(src => matchesExpectedPhoto(src, name, mode));
    assert.ok(
      image,
      `Missing ${mode} "${name}" photo in rendered homepage (checked ${sources.length} <img> sources)`,
    );
    const response = await fetch(image);
    assert.equal(response.status, 200, `Expected HTTP 200 for ${name} image (${image.href})`);
    assert.match(
      response.headers.get('content-type') ?? '',
      /^image\//,
      `Expected image/* content-type for ${name}`,
    );
    assert.ok(
      (await response.arrayBuffer()).byteLength > 0,
      `Expected non-empty image body for ${name}`,
    );
  }
});
