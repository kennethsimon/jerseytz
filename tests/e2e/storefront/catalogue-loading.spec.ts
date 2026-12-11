import { expect, test, type Page } from '@playwright/test';

async function deferRoute(page: Page, pathname: string) {
  let finish!: () => void;
  const gate = new Promise<void>(resolve => {
    finish = resolve;
  });
  await page.route(
    url => url.pathname === pathname,
    async route => {
      if (!route.request().headers()['rsc']) return route.continue();
      await gate;
      await route.continue();
    },
  );
  return finish;
}

test('slow league navigation keeps the workspace and localizes loading', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/shop/club-jerseys');
  const heading = page.getByRole('heading', { level: 1, name: 'Club Jerseys' });
  const filters = page.getByRole('complementary', { name: 'Catalogue filters' });
  const price = filters.locator('details').filter({ hasText: 'Price (TZS)' });
  const league = page
    .getByRole('navigation', { name: 'Browse leagues' })
    .locator('a[href*="/shop/league/"]')
    .first();
  const href = (await league.getAttribute('href'))!;
  const release = await deferRoute(page, href);
  const leagueCount = Number(await league.locator('.shop-league-count').textContent());
  const workspace = await heading.elementHandle();
  await price.locator('summary').click();
  await price.getByLabel('Minimum').fill('1000');
  await price.getByRole('button', { name: 'Apply price' }).click();
  await expect(page).toHaveURL(/min=1000/);

  try {
    await league.click();
    await expect(league).toHaveAttribute('data-pending', '');
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(heading).toBeVisible();
    await expect(price).toHaveAttribute('open', '');
    const region = page.getByRole('region', { name: 'Catalogue results' });
    const skeleton = region.locator('.store-skeleton-grid');
    await expect(region).toHaveAttribute('aria-busy', 'true');
    await expect(skeleton).toBeVisible();
    await expect(skeleton.locator('.store-skeleton').first()).toHaveCSS('animation-name', 'none');
  } finally {
    release();
  }

  await expect(page).toHaveURL(href + '?min=1000');
  await expect(league).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.shop-total')).toHaveText(
    `${leagueCount} ${leagueCount === 1 ? 'jersey' : 'jerseys'}`,
  );
  await expect(price).toHaveAttribute('open', '');
  await expect(page.locator('.store-skeleton-grid')).toHaveCount(0);
  expect(
    await page
      .getByRole('heading', { level: 1 })
      .evaluate((el, old) => el.isSameNode(old), workspace),
  ).toBe(true);
  await page.goBack();
  await expect(heading).toBeVisible();
  await expect(page).toHaveURL(/club-jerseys\?min=1000/);
  await page.goForward();
  await expect(league).toHaveAttribute('aria-current', 'page');
});

test('the later club wins when a league response arrives afterward', async ({ page }) => {
  await page.goto('/shop/club-jerseys');
  const league = page
    .getByRole('navigation', { name: 'Browse leagues' })
    .locator('a[href*="/shop/league/"]')
    .first();
  const club = page
    .getByRole('navigation', { name: 'Browse clubs' })
    .locator('a[href*="/shop/club/"]')
    .last();
  const leagueHref = (await league.getAttribute('href'))!;
  const clubHref = (await club.getAttribute('href'))!;
  const clubName = (await club.innerText()).trim();
  const release = await deferRoute(page, leagueHref);

  try {
    await league.click();
    await expect(league).toHaveAttribute('data-pending', '');
    await club.click();
    await expect(page).toHaveURL(clubHref);
    await expect(club).toHaveAttribute('aria-current', 'page');
  } finally {
    release();
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(clubName + ' Jerseys');
  await expect(page.getByRole('region', { name: 'Catalogue results' })).toHaveAttribute(
    'aria-busy',
    'false',
  );
  await expect(page.locator('.store-skeleton-grid')).toHaveCount(0);
});

test('mobile filters and pagination keep URL state without a loading replacement', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/shop');
  const results = page.getByRole('region', { name: 'Catalogue results' });
  const products = results.locator('.product');
  await expect(products).toHaveCount(4);
  await results.getByRole('button', { name: 'Load more' }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(products.nth(4)).toBeVisible();

  const sort = page.getByRole('combobox', { name: 'Sort by' });
  await sort.selectOption('price-desc');
  await expect(page).toHaveURL(/\/shop\?sort=price-desc$/);

  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: /Filters/ });
  const price = drawer.locator('details').filter({ hasText: 'Price (TZS)' });
  await price.locator('summary').click();
  await price.getByLabel('Minimum').fill('1000');
  await price.getByRole('button', { name: 'Apply price' }).click();
  await expect(drawer).toBeVisible();
  await expect(price).toHaveAttribute('open', '');
  await expect(page).toHaveURL(/sort=price-desc&min=1000/);
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(results).toHaveAttribute('aria-busy', 'false');
  await page.reload();
  await expect(sort).toHaveValue('price-desc');
  await expect(page.getByRole('button', { name: /Remove From/ })).toBeVisible();
});

test('loading boundaries preserve missing product status and account login redirect', async ({
  request,
}) => {
  const missingProduct = await request.get('/products/jersey-that-does-not-exist');
  expect(missingProduct.status()).toBe(404);

  const account = await request.get('/account/orders', { maxRedirects: 0 });
  expect(account.status()).toBe(307);
  expect(account.headers().location).toBe('/login?returnTo=%2Faccount%2Forders');
});
