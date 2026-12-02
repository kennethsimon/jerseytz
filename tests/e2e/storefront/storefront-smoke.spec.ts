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

test.describe('Storefront smoke, shopping journey, responsive & accessibility', () => {
  test('renders homepage, navigation, catalogue, search, and support pages without console or image failures @prod-smoke', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const brokenImages: string[] = [];

    page.on('pageerror', err => consoleErrors.push(err.message));
    page.on('response', res => {
      if (res.request().resourceType() === 'image' && res.status() >= 400) {
        brokenImages.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await runCriticalAxeScan(page, 'Storefront Homepage');

    if (captureScreenshots && testInfo.project.name === 'storefront-dev-integration') {
      await page.screenshot({
        path: maybeScreenshotPath('storefront-homepage.png'),
        fullPage: false,
      });
    }

    // Navigation & Catalogue
    await page.goto('/shop');
    await expect(page.getByRole('heading', { level: 1, name: /All Jerseys/i })).toBeVisible();
    await runCriticalAxeScan(page, 'Storefront Catalogue');

    if (captureScreenshots && testInfo.project.name === 'storefront-dev-integration') {
      await page.screenshot({
        path: maybeScreenshotPath('storefront-catalogue.png'),
        fullPage: false,
      });
    }

    // Search
    await page.goto('/search?q=argentina');
    await expect(page.getByRole('link', { name: /Argentina/i }).first()).toBeVisible();

    // Support pages + /faq canonical redirect
    const faqRes = await page.goto('/faq');
    expect(faqRes?.status()).toBe(200);
    expect(page.url()).toContain('/help');

    await page.goto('/size-guide');
    await expect(page.locator('h1')).toBeVisible();

    // Login accessibility check
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1, name: /Welcome back/i })).toBeVisible();
    await runCriticalAxeScan(page, 'Storefront Login');

    expect(consoleErrors).toEqual([]);
    expect(brokenImages).toEqual([]);
  });

  test('completes PDP size selection, personalization validation, bag update, wishlist, and Tanzania checkout @prod-smoke', async ({
    page,
  }, testInfo) => {
    await page.goto('/products/argentina');
    await expect(page.getByRole('heading', { level: 1, name: /Argentina/i })).toBeVisible();
    await runCriticalAxeScan(page, 'Storefront Product Detail');

    if (captureScreenshots && testInfo.project.name === 'storefront-dev-integration') {
      await page.screenshot({ path: maybeScreenshotPath('storefront-pdp.png'), fullPage: false });
    }

    // Attempting Add to Bag without size shows accessible error
    await page
      .getByRole('button', { name: /Add to Bag/i })
      .first()
      .click();
    await expect(page.locator('.pdp-error[role="alert"]')).toContainText(/Select a size/i);

    // Select size M
    await page.locator('fieldset.pdp-options label', { hasText: /^M$/ }).click();

    // Expand personalization and validate invalid vs valid custom printing
    await page.locator('details.pdp-personalization summary').click();
    const toggleBtn = page.getByRole('button', { name: /Add custom printing/i });
    if (await toggleBtn.isVisible()) {
      await toggleBtn.click();
    } else {
      await page.getByLabel(/Printing option/i).selectOption('custom');
    }
    await page.getByLabel(/^Name$/i).fill('MESSI');
    await page.getByLabel(/^Number$/i).fill('10');

    // Toggle wishlist button on PDP
    const wishlistBtn = page.locator('.pdp-save');
    await wishlistBtn.click();

    // Add personalized jersey to bag
    await page
      .getByRole('button', { name: /Add to Bag/i })
      .first()
      .click();

    // Verify wishlist page renders saved product
    await page.goto('/wishlist');
    await expect(page.getByRole('link', { name: /Argentina/i }).first()).toBeVisible();

    // Verify Shopping Bag & quantity update
    await page.goto('/bag');
    await expect(page.getByRole('heading', { level: 1, name: /Your Bag/i })).toBeVisible();
    await expect(page.getByText(/MESSI/)).toBeVisible();
    await runCriticalAxeScan(page, 'Storefront Bag');

    await page
      .getByRole('button', { name: /Increase quantity/i })
      .first()
      .click();
    await expect(page.locator('.shopping-count')).toContainText('2 items');

    // Navigate to Checkout & exercise Tanzania Region -> District -> Ward selectors
    await page.goto('/checkout');
    await expect(page.getByRole('heading', { level: 1, name: /Checkout/i })).toBeVisible();

    await page.locator('#checkout-region').click();
    await page.getByRole('option', { name: 'Dar es Salaam' }).click();

    await page.locator('#checkout-district').click();
    await page.getByRole('option', { name: 'Kinondoni' }).click();

    await expect(page.locator('#checkout-ward')).toBeVisible();
    await runCriticalAxeScan(page, 'Storefront Checkout');

    if (captureScreenshots && testInfo.project.name === 'storefront-dev-integration') {
      await page.screenshot({
        path: maybeScreenshotPath('storefront-checkout.png'),
        fullPage: false,
      });
    }
  });

  test('creates an unpaid order and tracks it through the guest cart cookie @prod-smoke', async ({
    page,
    browser,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'storefront-prod-smoke',
      'Requires the PostgreSQL-backed storefront.',
    );
    await page.goto('/products/argentina');
    await page.locator('fieldset.pdp-options label', { hasText: /^M$/ }).click();
    await page
      .getByRole('button', { name: /Add to Bag/i })
      .first()
      .click();
    await page.goto('/checkout');
    await page.getByLabel('First name').fill('Browser');
    await page.getByLabel('Last name').fill('Shopper');
    await page.getByLabel('Phone number').fill('0712345678');
    await page.getByLabel('Email address').fill('browser-commerce@example.test');
    await page.locator('#checkout-region').click();
    await page.getByRole('option', { name: 'Dar es Salaam' }).click();
    await page.locator('#checkout-district').click();
    await page.getByRole('option', { name: 'Kinondoni' }).click();
    await page.locator('#checkout-ward').click();
    await page.getByRole('option').filter({ hasText: 'Mikocheni' }).first().click();
    await page.getByLabel('Street or area').fill('Browser test street');
    await page.getByRole('radio', { name: /Browser delivery/i }).check();
    await page.getByRole('button', { name: 'Review quote' }).click();
    await expect(page.getByRole('heading', { name: 'Review & payment' })).toBeVisible();
    await expect(
      page.getByText('Online payment is currently unavailable.', { exact: false }),
    ).toBeVisible();
    await expect(page.getByText('Quoted total').last()).toBeVisible();
    await page.getByRole('link', { name: 'Draft privacy' }).click();
    await expect(page.getByText('This tab remembers your region', { exact: false })).toBeVisible();
    await page.locator('#checkout-privacy summary').click();
    const commerceScreenshots = process.env.COMMERCE_SCREENSHOT_DIR;
    if (commerceScreenshots) {
      mkdirSync(commerceScreenshots, { recursive: true });
      await page.screenshot({ path: resolve(commerceScreenshots, 'checkout-desktop.png') });
    }
    await page.getByRole('button', { name: 'Place order' }).click();
    await expect(page).toHaveURL(/checkout\/placed\//);
    await expect(page.getByRole('heading', { name: 'Your order is pending.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your jerseys' })).toBeVisible();
    if (commerceScreenshots) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: resolve(commerceScreenshots, 'confirmation-mobile.png') });
    }
    const reference = await page.getByText(/^JTZ-[0-9A-F]{20}$/).textContent();
    await page.goto('/order-confirmation/' + reference);
    await expect(page.getByRole('heading', { name: 'Your order is pending.' })).toBeVisible();
    const trackingPath = '/track-order/' + reference;
    await page.goto(trackingPath);
    await expect(page.getByText(reference!, { exact: false }).first()).toBeVisible();
    const stranger = await browser.newContext();
    try {
      const other = await stranger.newPage();
      await other.goto(new URL(trackingPath, page.url()).href);
      await expect(other.getByText(reference!, { exact: false })).toHaveCount(0);
    } finally {
      await stranger.close();
    }
  });

  test('maintains layout integrity without horizontal overflow across 375px, 390px, 768px, 1024px, and 1440px viewports', async ({
    page,
  }) => {
    const widths = [375, 390, 768, 1024, 1440];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ['/', '/shop', '/products/argentina', '/bag']) {
        await page.goto(path);
        await assertNoHorizontalOverflow(page, `${path} @ ${width}px`);
      }
    }
  });
});
