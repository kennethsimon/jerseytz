import { createHmac } from 'node:crypto';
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

    // 4. Verify jtz_staff_sid cookie security attributes (HttpOnly + SameSite=Strict)
    const ownerCookies = await context.cookies();
    const staffSid = ownerCookies.find(c => c.name === 'jtz_staff_sid');
    expect(staffSid).toBeDefined();
    expect(staffSid?.httpOnly).toBe(true);
    expect(staffSid?.sameSite).toBe('Strict');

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
