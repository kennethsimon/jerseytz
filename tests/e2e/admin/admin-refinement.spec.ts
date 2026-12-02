import { expect, test } from '@playwright/test';

test('command palette keeps focus, filters destinations and supports keyboard navigation', async ({
  page,
}) => {
  await page.goto('/admin');
  const trigger = page.getByRole('button', { name: 'Search admin' });
  await trigger.focus();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Quick jump' });
  const input = dialog.getByRole('searchbox', { name: 'Search admin destinations' });
  await expect(input).toBeFocused();

  await input.fill('no-matching-admin-destination');
  await expect(dialog.getByText('No destinations match your search.')).toBeVisible();
  await input.fill('Staff & invitations');
  await page.keyboard.press('ArrowDown');
  await expect(dialog.getByRole('link', { name: /Staff & invitations/ })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(input).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(input).toHaveValue('');
  await input.fill('Staff & invitations');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/admin\/settings\/staff$/);
  await expect(dialog).toBeHidden();
});

test('overview offers revenue data and the mobile drawer restores focus under reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin');
  await page.getByText('View revenue data', { exact: true }).click();
  await expect(page.getByRole('table', { name: 'Revenue data' })).toBeVisible();
  const trigger = page.getByRole('button', { name: 'Open navigation' });
  await trigger.click();
  const drawer = page.getByRole('dialog', { name: 'Admin navigation' });
  await expect(drawer.getByRole('link', { name: 'Overview' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(drawer).toBeHidden();
});

test('wide catalogue tables scroll within the mobile workspace', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/admin/products', '/admin/collections', '/admin/inventory']) {
    await page.goto(path);
    await expect(page.locator('main table').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  }
});
