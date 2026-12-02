import { expect, test } from '@playwright/test';

const apiOrigin = 'http://127.0.0.1:3105';

test.describe('Phase 12.2 — Customer Storefront Browser Auth & Account Flows', () => {
  test('registers customer, verifies OTP, preserves bag state, enforces HttpOnly cookie, manages security & signs out', async ({
    page,
    context,
    request,
  }) => {
    const uniqueSuffix = Date.now().toString().slice(-6);
    const email = `browser.fan.${uniqueSuffix}@jerseytz.co.tz`;
    const localPhone = `0718${uniqueSuffix}`;
    const initialPassphrase = 'kariakoo-derby-fan-passphrase-2026';
    const updatedPassphrase = 'kariakoo-derby-rotated-passphrase-2026';

    // 1. Unauthenticated access to /account redirects to /login
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();

    // 2. Seed shopping bag state in localStorage to verify preservation across auth transitions
    const sampleBagPayload = JSON.stringify([
      { id: 'argentina-home-26:M:none', slug: 'argentina', size: 'M', quantity: 1 },
    ]);
    await page.evaluate(raw => {
      localStorage.setItem('jerseytz-shopping-bag-v1', raw);
    }, sampleBagPayload);

    // 3. Navigate to /register (verify responsive mobile viewport first, then desktop)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Join the club.' })).toBeVisible();

    await page.fill('#auth-firstName', 'Zuwena');
    await page.fill('#auth-lastName', 'Mhando');
    await page.fill('#auth-phone', localPhone);
    await page.fill('#auth-email', email);
    await page.fill('#auth-password', initialPassphrase);
    await page.fill('#auth-confirmation', initialPassphrase);
    await page.check('#auth-policy');
    await page.getByRole('button', { name: 'Create Account' }).click();

    // 4. Redirects to /verify -> retrieve real OTP from dev sandbox outbox
    await expect(page).toHaveURL(/\/verify/);
    await expect(page.getByRole('heading', { name: 'Verify your details.' })).toBeVisible();

    const outboxRes = await request.get(
      `${apiOrigin}/api/v1/dev/testing/outbox?destination=${encodeURIComponent(email)}`,
    );
    expect(outboxRes.ok()).toBeTruthy();
    const outboxJson = (await outboxRes.json()) as { items: Array<{ code?: string }> };
    const otpCode = outboxJson.items[0]?.code;
    expect(otpCode).toMatch(/^\d{6}$/);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.fill('#auth-code', otpCode!);
    await page.getByRole('button', { name: 'Verify' }).click();

    // 5. Authenticated customer lands on /account with real profile hydrated from PostgreSQL
    await expect(page).toHaveURL(/\/account/);
    await expect(page.getByRole('heading', { name: 'Welcome to the club, Zuwena.' })).toBeVisible();

    // 6. Inspect browser cookies & Web Storage:
    //    - jtz_cust_sid MUST be HttpOnly: true and SameSite=Lax
    //    - localStorage MUST preserve shopping bag and contain ZERO auth tokens/secrets!
    const cookies = await context.cookies();
    const sidCookie = cookies.find(c => c.name === 'jtz_cust_sid');
    expect(sidCookie).toBeDefined();
    expect(sidCookie?.httpOnly).toBe(true);
    expect(sidCookie?.sameSite).toBe('Lax');

    const storageSnapshot = await page.evaluate(() => ({
      bag: localStorage.getItem('jerseytz-shopping-bag-v1'),
      keys: Object.keys(localStorage),
      sessionKeys: Object.keys(sessionStorage),
    }));
    expect(storageSnapshot.bag).toBe(sampleBagPayload);
    for (const k of [...storageSnapshot.keys, ...storageSnapshot.sessionKeys]) {
      expect(k.toLowerCase()).not.toContain('token');
      expect(k.toLowerCase()).not.toContain('password');
      expect(k.toLowerCase()).not.toContain('sid');
    }

    // 7. Page reload preserves server-verified customer session
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Welcome to the club, Zuwena.' })).toBeVisible();

    // 8. Visit /account/security -> change passphrase & inspect active session list
    await page.goto('/account/security');
    await expect(page.getByRole('heading', { name: 'Change password' })).toBeVisible();
    await expect(page.getByText('Current session')).toBeVisible();

    await page.fill('#auth-current', initialPassphrase);
    await page.fill('#auth-password', updatedPassphrase);
    await page.fill('#auth-confirm', updatedPassphrase);
    await page.getByRole('button', { name: 'Update Password' }).click();
    await expect(page.getByText(/Your password has been updated/i)).toBeVisible();

    // 9. Sign Out -> clears session cookie and blocks subsequent /account access
    await page.getByRole('button', { name: 'Sign Out', exact: true }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/account');
    await expect(page).toHaveURL(/\/login/);

    // 10. Sign back in using Tanzania local mobile number + updated passphrase!
    await page.fill('#auth-identifier', localPhone);
    await page.fill('#auth-password', updatedPassphrase);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/account/);
    await expect(page.getByRole('heading', { name: 'Welcome to the club, Zuwena.' })).toBeVisible();
  });
});
