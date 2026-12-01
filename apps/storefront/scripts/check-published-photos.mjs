import assert from 'node:assert/strict';
import { test } from 'node:test';

const storefront = process.env.STOREFRONT_TEST_URL ?? 'http://127.0.0.1:3000';

test('a clean production build serves every bundled collection and campaign photo', async () => {
  const page = await fetch(storefront);
  assert.equal(page.status, 200);
  const html = await page.text();
  const sources = Array.from(html.matchAll(/<img\b[^>]*\ssrc="([^"]+)"/g), ([, src]) =>
    new URL(src.replaceAll('&amp;', '&'), storefront),
  );

  for (const name of ['clubs', 'national', 'retro', 'lifestyle', 'promo']) {
    const image = sources.find(src => {
      const original = src.searchParams.get('url');
      return original?.startsWith(`/_next/static/media/${name}.`) && original.endsWith('.webp');
    });
    assert.ok(image, `Missing bundled ${name} photo in the rendered homepage`);
    const response = await fetch(image);
    assert.equal(response.status, 200, name);
    assert.match(response.headers.get('content-type') ?? '', /^image\//, name);
    assert.ok((await response.arrayBuffer()).byteLength > 0, name);
  }
});
