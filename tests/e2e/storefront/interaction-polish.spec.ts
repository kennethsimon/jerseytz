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
  const save = page.locator('.pdp-save');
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
  await page.route('**/api/v1/cart/items', route => route.abort('failed'));
  await page.goto('/products/argentina');
  await page.locator('fieldset.pdp-options label', { hasText: /^M$/ }).click();
  await page.getByRole('button', { name: 'Add to Bag' }).first().click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Couldn’t update your bag.' }),
  ).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Your Bag' })).toBeHidden();
});
