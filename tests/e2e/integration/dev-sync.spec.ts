import { expect, test } from '@playwright/test';

const adminOrigin = 'http://127.0.0.1:3101';
const storefrontOrigin = 'http://127.0.0.1:3100';

test.describe('Cross-application development synchronization (isolated dataset)', () => {
  test('published CMS announcement and inventory stock updates in Admin reflect immediately on Storefront', async ({
    page,
    request,
  }) => {
    // 1. Read current CMS state from Admin API
    const cmsGet = await request.get(`${adminOrigin}/admin-api/storefront`);
    expect(cmsGet.status()).toBe(200);
    const cmsState = (await cmsGet.json()) as { revision: number };

    const uniqueBannerMessage = 'Matchday Express Dispatch Active Across Dar es Salaam';
    const annSave = await request.post(`${adminOrigin}/admin-api/storefront`, {
      headers: {
        origin: adminOrigin,
        'content-type': 'application/json',
      },
      data: {
        action: 'save-announcement',
        revision: cmsState.revision,
        payload: {
          id: 'ann-e2e-sync-test',
          name: 'E2E Sync Test Announcement',
          message: uniqueBannerMessage,
          treatment: 'accent',
          priority: 999,
          active: true,
        },
      },
    });
    expect(annSave.status()).toBe(200);
    const savedCms = (await annSave.json()) as { storefront: { revision: number } };

    // 2. Verify published announcement renders on Storefront
    await page.goto(storefrontOrigin);
    await expect(page.getByText(uniqueBannerMessage)).toBeVisible();

    // 3. Adjust stock in Admin Inventory and verify variant stock reflects on Storefront PDP
    const invGet = await request.get(`${adminOrigin}/admin-api/inventory`);
    expect(invGet.status()).toBe(200);
    const invBundle = (await invGet.json()) as {
      inventory: { revision: number; locations: { id: string }[] };
      catalogue: { products: { id: string; variants: { id: string; size: string }[] }[] };
    };
    const locId = invBundle.inventory.locations[0]!.id;
    const arg = invBundle.catalogue.products.find(p => p.id === 'argentina')!;
    const sVariant = arg.variants.find(v => v.size === 'S')!;

    const adjRes = await request.post(`${adminOrigin}/admin-api/inventory`, {
      headers: {
        origin: adminOrigin,
        'content-type': 'application/json',
      },
      data: {
        action: 'adjust',
        revision: invBundle.inventory.revision,
        payload: {
          locationId: locId,
          type: 'set',
          reason: 'count',
          notes: 'E2E stock verification',
          lines: [{ variantId: sVariant.id, quantity: 0 }],
        },
      },
    });
    expect(adjRes.status()).toBe(200);

    await page.goto(`${storefrontOrigin}/products/argentina`);
    const sizeSInput = page
      .locator('fieldset.pdp-options label', { hasText: /^S$/ })
      .locator('input[type="radio"]');
    await expect(sizeSInput).toBeDisabled();

    // Restore size S stock after assertion
    const invAfter = (await (await request.get(`${adminOrigin}/admin-api/inventory`)).json()) as {
      inventory: { revision: number };
    };
    const restoreRes = await request.post(`${adminOrigin}/admin-api/inventory`, {
      headers: {
        origin: adminOrigin,
        'content-type': 'application/json',
      },
      data: {
        action: 'adjust',
        revision: invAfter.inventory.revision,
        payload: {
          locationId: locId,
          type: 'set',
          reason: 'count',
          notes: 'Restore E2E stock baseline',
          lines: [{ variantId: sVariant.id, quantity: 12 }],
        },
      },
    });
    expect(restoreRes.status()).toBe(200);

    // 4. Clean up E2E announcement
    const cleanupRes = await request.post(`${adminOrigin}/admin-api/storefront`, {
      headers: {
        origin: adminOrigin,
        'content-type': 'application/json',
      },
      data: {
        action: 'delete-announcement',
        revision: savedCms.storefront.revision,
        payload: { announcementId: 'ann-e2e-sync-test' },
      },
    });
    expect(cleanupRes.status()).toBe(200);
  });
});
