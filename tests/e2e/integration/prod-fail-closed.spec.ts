import { expect, test } from '@playwright/test';

const prodStorefront = 'http://127.0.0.1:3102';
const prodAdmin = 'http://127.0.0.1:3103';

test.describe('Production build fail-closed security & headers verification', () => {
  test('rejects development-only storefront routes, simulated checkout, and emits security headers', async ({
    request,
  }) => {
    const homeRes = await request.get(`${prodStorefront}/`);
    expect(homeRes.status()).toBe(200);
    expect(homeRes.headers()['x-powered-by']).toBeUndefined();
    expect(homeRes.headers()['x-content-type-options']).toBe('nosniff');
    expect(homeRes.headers()['x-frame-options']).toBe('DENY');
    expect(homeRes.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(homeRes.headers()['strict-transport-security']).toContain('max-age=63072000');

    expect((await request.get(`${prodStorefront}/dev/account`)).status()).toBe(404);
    expect((await request.get(`${prodStorefront}/dev/auth/login`)).status()).toBe(404);
    expect((await request.get(`${prodStorefront}/api/dev-account`)).status()).toBe(404);

    const simRes = await request.post(`${prodStorefront}/api/checkout/simulate`, {
      headers: { origin: prodStorefront, 'content-type': 'application/json' },
      data: {},
    });
    expect(simRes.status()).toBe(404);

    const robotsRes = await request.get(`${prodStorefront}/robots.txt`);
    expect(robotsRes.status()).toBe(200);
    expect(await robotsRes.text()).toContain('Disallow: /checkout');

    const sitemapRes = await request.get(`${prodStorefront}/sitemap.xml`);
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).toContain('/products/argentina');
  });

  test('rejects all mock /admin pages and /admin-api/* handlers in production builds', async ({
    request,
  }) => {
    const adminRoot = await request.get(`${prodAdmin}/admin`);
    expect(adminRoot.status()).toBe(404);
    expect(adminRoot.headers()['x-powered-by']).toBeUndefined();
    expect(adminRoot.headers()['x-frame-options']).toBe('DENY');

    expect((await request.get(`${prodAdmin}/admin/orders`)).status()).toBe(404);
    expect((await request.get(`${prodAdmin}/admin/settings/staff`)).status()).toBe(404);
    expect((await request.get(`${prodAdmin}/admin-api/discounts`)).status()).toBe(404);
    expect((await request.get(`${prodAdmin}/admin-api/settings`)).status()).toBe(404);
  });
});
