import { expect, test } from '@playwright/test';

test('search preserves native focus and remains usable after rapid reopening @prod-smoke', async ({
  page,
}) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Search', exact: true });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Search JerseyTZ' });
  const search = dialog.getByRole('searchbox');
  await expect(search).toBeFocused();
  await search.fill('argentina');
  await expect(dialog.getByRole('heading', { name: 'Matching jerseys' })).toBeVisible();
  await search.fill('abcxyz-unused-jersey-123');
  await expect(dialog.getByRole('heading', { name: 'No matches found.' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(search).toBeFocused();
  await dialog.getByRole('button', { name: 'Close search' }).click();
  await expect(trigger).toBeFocused();
});

test('dropdown closes with Escape and mobile menu restores focus under reduced motion @prod-smoke', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const dropdown = page.getByRole('button', { name: 'Jerseys', exact: true });
  if (await dropdown.isVisible()) {
    await dropdown.click();
    await expect(dropdown).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(
      page.locator('#jersey-links').getByRole('link', { name: 'All Jerseys' }),
    ).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dropdown).toBeFocused();
    await expect(dropdown).toHaveAttribute('aria-expanded', 'false');
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const openMenu = page.getByRole('button', { name: 'Open navigation' });
  await openMenu.click();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(openMenu).toBeFocused();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe(
    'auto',
  );
});

test('wishlist feedback replaces the previous status and cart validates size inline @prod-smoke', async ({
  page,
}) => {
  await page.goto('/products/argentina');
  const save = page.getByRole('button', { name: 'Save Argentina' });
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  await save.click();
  await expect(page.getByText('Saved to your wishlist', { exact: true })).toBeVisible();
  await save.click();
  await expect(page.getByText('Removed from your wishlist', { exact: true })).toBeVisible();
  await expect(page.getByText('Saved to your wishlist', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add to Bag' }).first().click();
  await expect(page.locator('.pdp-error').filter({ hasText: /size/i })).toBeVisible();
});

test('a cart connection failure leaves the purchase unconfirmed @prod-smoke', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'storefront-prod-smoke', 'Requires the production cart API.');
  await page.route('**/api/v1/cart', route => route.fulfill({ json: { items: [] } }));
  await page.route('**/api/v1/cart/items', route => route.abort('failed'));
  await page.goto('/products/argentina');
  await page.locator('fieldset.pdp-options:visible label', { hasText: /^M$/ }).click();
  await page.getByRole('button', { name: 'Add to Bag' }).first().click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Couldn’t update your bag.' }),
  ).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Your Bag' })).toBeHidden();
});

const cartItem = {
  id: 'line-1',
  productId: 'argentina',
  variantId: 'argentina-M',
  slug: 'argentina',
  name: 'Argentina',
  size: 'M',
  edition: 'Stadium',
  editionId: 'stadium',
  quantity: 1,
  unitPrice: 65000,
  currency: 'TZS',
  inventory: 5,
  issues: [],
  priceChanged: false,
};

test('delivery option failure and retry preserve checkout contact fields @prod-smoke', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'storefront-prod-smoke', 'Requires the live checkout UI.');

  await page.route('**/api/v1/cart', route => route.fulfill({ json: { items: [cartItem] } }));

  let requests = 0;
  const releases: (() => void)[] = [];
  await page.route('**/api/v1/delivery/options?*', async route => {
    const attempt = ++requests;
    await new Promise<void>(resolve => {
      releases.push(resolve);
    });
    if (attempt === 1) {
      await route.fulfill({ status: 503, json: {} });
    } else {
      await route.fulfill({
        json: { rates: [], pickup: [{ id: 'pickup-1', name: 'Store pickup', street: 'Tanzania' }] },
      });
    }
  });

  await page.goto('/checkout');
  const firstName = page.getByLabel(/First name/i);
  await firstName.fill('Amani');
  const section = page.locator('.checkout-section').filter({ hasText: 'Delivery method' });
  const review = page.getByRole('button', { name: 'Review quote' });
  try {
    await expect(section.locator('.store-skeleton')).toHaveCount(2);
    await expect(review).toBeDisabled();
    releases[0]();
    await expect(section.getByRole('alert')).toContainText('Delivery options could not be loaded.');
    await expect(firstName).toHaveValue('Amani');

    await section.getByRole('button', { name: 'Try again' }).click();
    await expect(section.locator('.store-skeleton')).toHaveCount(2);
    releases[1]();
    await expect(section.getByRole('radio', { name: /Store pickup/ })).toBeVisible();
    await expect(section.locator('.store-skeleton')).toHaveCount(0);
    await expect(firstName).toHaveValue('Amani');
  } finally {
    for (const release of releases) release();
  }
});

test('bag quantity waits for the confirmed cart and disables duplicate row updates @prod-smoke', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'storefront-prod-smoke', 'Requires the live shopping bag.');

  let finish!: () => void;
  const gate = new Promise<void>(resolve => {
    finish = resolve;
  });
  await page.route('**/api/v1/cart', route => route.fulfill({ json: { items: [cartItem] } }));
  await page.route('**/api/v1/cart/items/line-1', async route => {
    expect(route.request().method()).toBe('PATCH');
    expect(route.request().postDataJSON()).toEqual({ quantity: 2 });
    await gate;
    await route.fulfill({ json: { items: [{ ...cartItem, quantity: 2 }] } });
  });
  await page.goto('/bag');
  const row = page.locator('.shopping-item');
  const increase = row.getByRole('button', { name: 'Increase quantity' });
  try {
    await increase.click();
    await expect(row).toHaveAttribute('aria-busy', 'true');
    await expect(increase).toBeDisabled();
    await expect(row.locator('output')).toHaveText('1');
  } finally {
    finish();
  }
  await expect(row).toHaveAttribute('aria-busy', 'false');
  await expect(row.locator('output')).toHaveText('2');
  await expect(increase).toBeEnabled();
});
