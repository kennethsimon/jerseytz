import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { assertNoHorizontalOverflow, runCriticalAxeScan } from '../helpers/a11y-and-layout.ts';

const captureScreenshots = process.env.CAPTURE_E2E_SCREENSHOTS === '1';
const screenshotDir = resolve(process.cwd(), 'docs/implementation/screenshots');

function maybeScreenshotPath(filename: string): string | undefined {
  if (!captureScreenshots) return undefined;
  mkdirSync(screenshotDir, { recursive: true });
  return resolve(screenshotDir, filename);
}

test.describe('Admin development preview smoke, RBAC enforcement, responsive & accessibility', () => {
  test('renders overview, sidebar navigation, catalogue, inventory, orders, customers, payments, CMS, analytics, and settings', async ({
    page,
  }) => {
    await page.goto('/admin');
    await expect(page.locator('main h1').first()).toBeVisible();
    await runCriticalAxeScan(page, 'Admin Overview');
    if (captureScreenshots) {
      await page.screenshot({ path: maybeScreenshotPath('admin-overview.png'), fullPage: false });
    }

    // Products
    await page.getByRole('link', { name: 'Products', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/products/);
    await expect(page.locator('main h1').first()).toBeVisible();
    await runCriticalAxeScan(page, 'Admin Products');
    if (captureScreenshots) {
      await page.screenshot({ path: maybeScreenshotPath('admin-products.png'), fullPage: false });
    }

    // Inventory
    await page.goto('/admin/inventory');
    await expect(page.locator('main h1').first()).toBeVisible();
    if (captureScreenshots) {
      await page.screenshot({ path: maybeScreenshotPath('admin-inventory.png'), fullPage: false });
    }

    // Orders
    await page.goto('/admin/orders');
    await expect(page.locator('main h1').first()).toBeVisible();
    await runCriticalAxeScan(page, 'Admin Orders');
    if (captureScreenshots) {
      await page.screenshot({ path: maybeScreenshotPath('admin-orders.png'), fullPage: false });
    }

    // Customers, Payments, CMS, Analytics, Settings
    for (const route of [
      '/admin/customers',
      '/admin/payments',
      '/admin/storefront',
      '/admin/analytics',
      '/admin/settings',
      '/admin/settings/staff',
    ]) {
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      if (route === '/admin/analytics') {
        await runCriticalAxeScan(page, 'Admin Analytics');
        if (captureScreenshots) {
          await page.screenshot({
            path: maybeScreenshotPath('admin-analytics.png'),
            fullPage: false,
          });
        }
      }
    }
  });

  test('enforces granular RBAC on both UI routes and /admin-api/* handlers for restricted preview roles', async ({
    page,
    context,
    baseURL,
  }) => {
    const origin = baseURL ?? 'http://127.0.0.1:3101';
    await context.addCookies([
      {
        name: 'jerseytz_dev_staff_id',
        value: 'staff-support',
        url: origin,
      },
    ]);

    // Restricted UI route renders access denied screen for Customer Support role
    await page.goto('/admin/settings/security');
    await expect(page.getByText(/Access restricted|permission/i).first()).toBeVisible();

    // Direct POST to protected /admin-api/discounts is rejected with 403 before mutation executes
    const discountRes = await page.request.post(`${origin}/admin-api/discounts`, {
      headers: {
        origin,
        'content-type': 'application/json',
      },
      data: { action: 'generate-code', revision: 0, payload: { prefix: 'HACK' } },
    });
    expect(discountRes.status()).toBe(403);

    // Direct POST to protected /admin-api/storefront is rejected with 403
    const cmsRes = await page.request.post(`${origin}/admin-api/storefront`, {
      headers: {
        origin,
        'content-type': 'application/json',
      },
      data: { action: 'publish-homepage', revision: 0, payload: {} },
    });
    expect(cmsRes.status()).toBe(403);
  });

  test('maintains admin layout responsiveness across 375px, 768px, 1024px, and 1440px', async ({
    page,
  }) => {
    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/admin');
      await expect(page.locator('main h1').first()).toBeVisible();
      await assertNoHorizontalOverflow(page, `/admin @ ${width}px`);
    }
  });
});
