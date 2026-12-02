import { createHmac, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const apiOrigin = 'http://127.0.0.1:3105';
const SEEDED_OWNER_EMAIL = 'owner.dev@jerseytz.co.tz';
const SEEDED_PASSPHRASE = 'DevOnly-JerseyTZ-Test-Passphrase-2026!';

/**
 * Pure RFC 4648 Base32 + RFC 6238 HMAC-SHA1 TOTP generator (6 digits, 30-second window).
 */
function generateTotpCode(base32Secret: string, nowMs = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = base32Secret.replace(/=+$/g, '').replace(/\s+/g, '').toUpperCase();
  let bits = '';
  for (const ch of clean) {
    const val = alphabet.indexOf(ch);
    if (val < 0) throw new Error(`Invalid Base32 character: ${ch}`);
    bits += val.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  }
  const key = Buffer.from(bytes);

  const counter = BigInt(Math.floor(nowMs / 1000 / 30));
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(counter, 0);

  const digest = createHmac('sha1', key).update(counterBuf).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

test.describe('Phase 12.2 — Administrative Staff Login, TOTP MFA, Invitations & RBAC Browser Suite', () => {
  test('signs in Owner, enrolls TOTP MFA, invites restricted Support staff, enforces RBAC & revokes session on logout', async ({
    page,
    context,
    browser,
    request,
  }) => {
    page.setDefaultTimeout(10_000);
    const uniqueSuffix = Date.now().toString().slice(-6);
    const invitedEmail = `support.invite.${uniqueSuffix}@jerseytz.co.tz`;
    const invitedPassphrase = 'invited-support-agent-passphrase-2026';

    // 1. Sign in at /admin/login as seeded Store Owner (first sign-in requires TOTP MFA enrollment)
    await page.goto('/admin/login');
    await expect(page.getByRole('heading', { name: 'Staff sign in' })).toBeVisible();

    await page.fill('#staff-email', SEEDED_OWNER_EMAIL);
    await page.fill('#staff-password', SEEDED_PASSPHRASE);
    await page.getByRole('button', { name: 'Continue' }).click();

    // 2. Redirected to /admin/mfa -> extract manual TOTP secret, compute live 6-digit code & confirm
    await expect(page).toHaveURL(/\/admin\/mfa/);
    const manualSecretEl = page.getByTestId('mfa-manual-secret');
    await expect(manualSecretEl).toBeVisible();
    const manualSecret = (await manualSecretEl.textContent())?.trim() ?? '';
    expect(manualSecret.length).toBeGreaterThan(10);

    await page.fill('#mfa-code', generateTotpCode(manualSecret));
    await page.getByRole('button', { name: 'Confirm & activate MFA' }).click();

    // 3. Recovery codes screen displayed once -> continue into /admin
    await expect(page.getByRole('heading', { name: 'Save your recovery codes' })).toBeVisible();
    await page.getByRole('button', { name: 'Continue to Admin' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Catalogue and stock' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recent orders' })).toBeVisible();
    await expect(page.getByText('Preview data', { exact: true })).toHaveCount(0);

    // 4. Verify jtz_staff_sid cookie security attributes (HttpOnly + SameSite=Strict)
    const ownerCookies = await context.cookies();
    const staffSid = ownerCookies.find(c => c.name === 'jtz_staff_sid');
    expect(staffSid).toBeDefined();
    expect(staffSid?.httpOnly).toBe(true);
    expect(staffSid?.sameSite).toBe('Strict');

    await test.step('Open authenticated dashboard sections without falling back to preview data', async () => {
      const sections = [
        ['customers', 'Customers'],
        ['delivery', 'Delivery'],
        ['payments', 'Payments'],
        ['discounts', 'Discounts'],
        ['marketing', 'Campaigns'],
        ['storefront', 'Storefront Content'],
        ['analytics', 'Analytics'],
        ['reports', 'Reports'],
        ['support', 'Customer Support'],
      ];
      for (const [path, title] of sections) {
        const response = await page.goto('/admin/' + path);
        expect(response?.status(), path).toBe(200);
        await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
        if (path === 'delivery' || path === 'storefront') {
          const links = page
            .locator('.catalog-section')
            .filter({ has: page.getByRole('heading', { name: 'Available workspaces' }) });
          await expect(
            links.getByRole('link', {
              name: path === 'delivery' ? 'Shipments' : 'Media library',
            }),
          ).toBeVisible();
        } else {
          await expect(page.getByRole('heading', { name: 'Workspace pending' })).toBeVisible();
        }
      }
    });

    await test.step('Show and cancel a live order from the restored details layout', async () => {
      const csrf = ownerCookies.find(cookie => cookie.name === 'jtz_staff_csrf')!.value;
      const headers = { Origin: 'http://127.0.0.1:3101', 'X-CSRF-Token': csrf };
      const options = await context.request.get(
        `${apiOrigin}/api/v1/delivery/options?region=07&district=07-01`,
      );
      expect(options.ok()).toBeTruthy();
      const { rates } = await options.json();
      const draft = await context.request.post(`${apiOrigin}/api/v1/admin/orders/drafts`, {
        headers,
        data: {
          source: 'phone',
          contact: {
            name: 'Order Review Shopper',
            email: 'review@example.test',
            phone: '0712345678',
          },
          items: [{ variantId: 'e2e-argentina-m', quantity: 1 }],
          selection: {
            version: 0,
            rateId: rates[0].id,
            destination: {
              region: '07',
              district: '07-01',
              ward: '07-01-152-14',
              street: 'Review test street',
            },
          },
        },
      });
      expect(draft.ok(), await draft.text()).toBeTruthy();
      const { id: draftId } = await draft.json();
      const converted = await context.request.post(
        `${apiOrigin}/api/v1/admin/orders/drafts/${draftId}/convert`,
        {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
        },
      );
      expect(converted.ok(), await converted.text()).toBeTruthy();
      const order = await converted.json();
      await page.goto('/admin/orders/' + order.id);
      await expect(page.getByRole('heading', { name: 'Order #' + order.reference })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Order items' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Financial summary' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Order timeline' })).toBeVisible();
      await expect(page.getByText('Order Review Shopper')).toBeVisible();
      const screenshots = process.env.COMMERCE_SCREENSHOT_DIR;
      if (screenshots) {
        mkdirSync(screenshots, { recursive: true });
        await page.screenshot({ path: join(screenshots, 'order-details-desktop.png') });
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.getByRole('heading', { name: 'Delivery information' })).toBeVisible();
        await page.screenshot({ path: join(screenshots, 'order-details-mobile.png') });
        await page.setViewportSize({ width: 1440, height: 900 });
      }
      await page.getByRole('button', { name: 'Cancel order' }).click();
      await page.getByRole('button', { name: 'Confirm cancellation' }).click();
      await expect(page.getByText('Order cancelled.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
    });

    await test.step('Create live stock and receive a partial transfer through the admin', async () => {
      const csrf = ownerCookies.find(cookie => cookie.name === 'jtz_staff_csrf')?.value;
      expect(csrf).toBeTruthy();
      const headers = { Origin: 'http://127.0.0.1:3101', 'X-CSRF-Token': csrf! };
      const request = context.request;
      const create = await request.post(`${apiOrigin}/api/v1/admin/inventory/locations`, {
        headers,
        data: { name: 'Browser Receipt Store', code: `BROWSER-${uniqueSuffix}` },
      });
      expect(create.ok(), await create.text()).toBeTruthy();
      const receiving = await create.json();
      const transferred = await request.post(`${apiOrigin}/api/v1/admin/inventory/transfers`, {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data: {
          sourceLocationId: 'e2e-catalogue-warehouse',
          destinationLocationId: receiving.id,
          items: [{ variantId: 'e2e-argentina-m', quantity: 2 }],
        },
      });
      expect(transferred.ok(), await transferred.text()).toBeTruthy();
      const transfer = await transferred.json();
      const dispatch = await request.post(
        `${apiOrigin}/api/v1/admin/inventory/transfers/${transfer.id}/dispatch`,
        {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
        },
      );
      expect(dispatch.ok(), await dispatch.text()).toBeTruthy();

      for (const endpoint of ['', '/movements', '/stock-counts', '/transfers']) {
        const response = await request.get(
          `${apiOrigin}/api/v1/admin/inventory${endpoint}?limit=100&page=1`,
        );
        expect(response.ok(), `${endpoint}: ${await response.text()}`).toBeTruthy();
      }
      await page.goto('/admin/inventory/locations');
      await expect(page.getByRole('heading', { name: 'Incoming transfers' })).toBeVisible();
      const transferRow = page
        .locator('.catalog-picker-row')
        .filter({ hasText: transfer.reference });
      await transferRow.getByRole('button', { name: 'Record receipt' }).click();
      await page.getByLabel('E2E-ARG-M · 2 remaining').fill('1');
      await page.getByRole('button', { name: 'Save receipt' }).click();
      await expect(page.getByText('Receipt recorded.')).toBeVisible();

      const balance = await request.get(
        `${apiOrigin}/api/v1/admin/inventory?locationId=${receiving.id}`,
      );
      expect(balance.ok(), await balance.text()).toBeTruthy();
      expect(await balance.json()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ variantId: 'e2e-argentina-m', onHand: 1, incoming: 1 }),
        ]),
      );
    });

    await test.step('Publish and archive an admin-created jersey', async () => {
      const csrf = ownerCookies.find(cookie => cookie.name === 'jtz_staff_csrf')!.value;
      const headers = { Origin: 'http://127.0.0.1:3101', 'X-CSRF-Token': csrf };
      const request = context.request;
      const brand = await request.post(`${apiOrigin}/api/v1/admin/brands`, {
        headers,
        data: { name: `Browser Kitmaker ${uniqueSuffix}` },
      });
      const team = await request.post(`${apiOrigin}/api/v1/admin/teams`, {
        headers,
        data: {
          name: `Browser National Team ${uniqueSuffix}`,
          type: 'national',
          country: 'Tanzania',
        },
      });
      expect(brand.ok(), await brand.text()).toBeTruthy();
      expect(team.ok(), await team.text()).toBeTruthy();
      const title = `Browser Jersey ${uniqueSuffix}`;
      const slug = `browser-jersey-${uniqueSuffix}`;
      await page.goto('/admin/products/new');
      await page.getByLabel('Product name').fill(title);
      await page
        .getByLabel('Full description')
        .fill('A synthetic jersey for browser lifecycle testing.');
      await page.getByLabel('Selling price', { exact: true }).fill('65000');
      await page.getByLabel('Season', { exact: true }).fill('2026');
      await page.getByLabel('Edition', { exact: true }).fill('Home jersey');
      await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('national');
      await page
        .getByRole('combobox', { name: 'Team', exact: true })
        .selectOption((await team.json()).id);
      await page
        .getByRole('combobox', { name: 'Brand', exact: true })
        .selectOption((await brand.json()).id);
      await page.getByRole('combobox', { name: 'Add a size' }).selectOption('M');
      await page.getByRole('button', { name: 'Add size', exact: true }).click();
      await page.getByLabel('Track M', { exact: true }).check();
      await page.getByLabel('Enable personalization').check();
      await page
        .getByLabel('Upload images')
        .setInputFiles('apps/storefront/public/images/catalogue/argentina.webp');
      await page.getByLabel('Primary image alt text').fill('Synthetic catalogue test jersey');
      await page.getByRole('button', { name: 'Save as draft' }).click();
      await expect(page).toHaveURL(/\/admin\/products\/[0-9a-f-]{36}$/);
      const id = new URL(page.url()).pathname.split('/').at(-1);
      const detail = `${apiOrigin}/api/v1/catalogue/products/${slug}`;
      expect((await request.get(detail)).status()).toBe(404);
      const draft = await request.get(`${apiOrigin}/api/v1/admin/products/${id}`);
      expect(draft.ok(), await draft.text()).toBeTruthy();
      const { variants } = await draft.json();
      const adjusted = await request.post(`${apiOrigin}/api/v1/admin/inventory/adjustments`, {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data: {
          locationId: 'e2e-catalogue-warehouse',
          reason: 'Browser test receipt',
          items: [{ variantId: variants[0].id, operation: 'receive', quantity: 5 }],
        },
      });
      expect(adjusted.ok(), await adjusted.text()).toBeTruthy();
      await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('active');
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(page.getByText('Changes saved.', { exact: true })).toBeVisible();
      await expect.poll(async () => (await request.get(detail)).status()).toBe(200);

      if (existsSync('apps/storefront/.next/BUILD_ID')) {
        const storefront = await browser.newContext({ baseURL: 'http://127.0.0.1:3102' });
        try {
          const shopper = await storefront.newPage();
          await shopper.goto(`/search?q=${encodeURIComponent(title)}`);
          await shopper
            .getByRole('link', { name: new RegExp(title) })
            .first()
            .click();
          await expect(shopper.getByRole('heading', { name: title, level: 1 })).toBeVisible();
          await expect(shopper.getByText(/65,000/).first()).toBeVisible();
          await expect(shopper.getByText(/Sample prices and sizes/)).toHaveCount(0);
          await expect
            .poll(() =>
              shopper
                .locator('.pdp-layout img')
                .first()
                .evaluate(image => (image as HTMLImageElement).naturalWidth),
            )
            .toBeGreaterThan(0);
          await expect(shopper.locator('details.pdp-personalization')).toBeVisible();
          const dir = process.env.PHASE_123_SCREENSHOTS;
          if (dir) {
            mkdirSync(dir, { recursive: true });
            await page.screenshot({ path: join(dir, 'admin-product-desktop.png') });
            await shopper.setViewportSize({ width: 390, height: 844 });
            await shopper.screenshot({ path: join(dir, 'storefront-product-mobile.png') });
          }
          await shopper.locator('fieldset.pdp-options label', { hasText: /^M$/ }).click();
          await shopper
            .getByRole('button', { name: /Add to Bag/i })
            .first()
            .click();
          await shopper.goto('/bag');
          await expect(shopper.getByRole('link', { name: title }).first()).toBeVisible();
        } finally {
          await storefront.close();
        }
      }

      await page.getByRole('button', { name: 'Archive', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Archive', exact: true }).click();
      await expect.poll(async () => (await request.get(detail)).status()).toBe(404);
    });

    // 5. Store Owner creates a custom role & views live PostgreSQL audit logs
    await page.goto('/admin/settings/roles/new');
    await page
      .getByPlaceholder('e.g. Regional Warehouse Supervisor')
      .fill(`QA Auditor ${uniqueSuffix}`);
    await page
      .getByPlaceholder('Summarize operational responsibilities…')
      .fill('Read-only order & analytics inspection');
    await page.getByPlaceholder('Search permissions…').fill('orders.read');
    await page.locator('label.stg-perm-item input[type="checkbox"]').first().check();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/admin\/settings\/roles\/role-/);

    await page.goto('/admin/settings/activity');
    await expect(page.getByText(/Append-only PostgreSQL security audit ledger/i)).toBeVisible();
    await expect(page.locator('table.catalog-table tbody tr').first()).toBeVisible();

    // 6. Store Owner invites a restricted Customer Support staff member
    await page.goto('/admin/settings/staff/new');
    await page.getByPlaceholder('e.g. Salim').fill('Farida');
    await page.getByPlaceholder('e.g. Mtui').fill('Kassim');
    await page.getByPlaceholder('salim@jerseytz.co.tz').fill(invitedEmail);
    await page.getByLabel('Assigned role *').selectOption('role-customer-support');
    await page.getByRole('button', { name: 'Send staff invitation' }).click();
    await expect(page).toHaveURL(/\/admin\/settings\/staff\/invitations/);
    await expect(page.getByText(invitedEmail, { exact: true })).toBeVisible();

    // Retrieve raw invitation token from dev sandbox outbox
    const outboxRes = await request.get(
      `${apiOrigin}/api/v1/dev/testing/outbox?destination=${encodeURIComponent(invitedEmail)}&template=staff_invitation`,
    );
    const outboxJson = (await outboxRes.json()) as { items: Array<{ token?: string }> };
    const inviteToken = outboxJson.items[0]?.token;
    expect(inviteToken).toBeTruthy();

    // 7. Accept invitation in an isolated fresh browser context & enroll TOTP MFA
    const supportContext = await browser.newContext({ baseURL: 'http://127.0.0.1:3101' });
    const supportPage = await supportContext.newPage();

    await supportPage.goto(`/admin/accept-invite?token=${encodeURIComponent(inviteToken!)}`);
    await expect(supportPage.getByText(invitedEmail).first()).toBeVisible();
    await supportPage.fill('#invite-password', invitedPassphrase);
    await supportPage.fill('#invite-confirm-password', invitedPassphrase);
    await supportPage.getByRole('button', { name: 'Activate account & continue' }).click();

    await expect(supportPage).toHaveURL(/\/admin\/mfa/);
    const supportSecretEl = supportPage.getByTestId('mfa-manual-secret');
    await expect(supportSecretEl).toBeVisible();
    const supportSecret = (await supportSecretEl.textContent())?.trim() ?? '';

    await supportPage.fill('#mfa-code', generateTotpCode(supportSecret));
    await supportPage.getByRole('button', { name: 'Confirm & activate MFA' }).click();
    await supportPage.getByRole('button', { name: 'Continue to Admin' }).click();
    await expect(supportPage).toHaveURL(/\/admin$/);

    // 8. Verify restricted Customer Support RBAC in UI:
    //    - Sidebar hides Staff & permissions
    //    - Direct navigation to /admin/settings/security renders AccessDeniedView!
    await expect(
      supportPage
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Staff & permissions' }),
    ).toHaveCount(0);

    await supportPage.goto('/admin/settings/security');
    await expect(supportPage.getByText('Access restricted')).toBeVisible();

    // 9. Sign out Support staff -> redirects to /admin/login and subsequent /admin navigation requires sign-in!
    await supportPage.locator('details.admin-profile summary').click();
    await supportPage.getByTestId('admin-signout-button').click();
    await expect(supportPage).toHaveURL(/\/admin\/login/);

    await supportPage.goto('/admin');
    await expect(supportPage).toHaveURL(/\/admin\/login/);

    await supportContext.close();
  });
});
