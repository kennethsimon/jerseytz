import { describe, expect, it } from 'vitest';
import { POST as evaluateDiscountsRoute } from '../app/api/discounts/evaluate/route.ts';
import { POST as newsletterRoute } from '../app/api/newsletter/subscribe/route.ts';
import { POST as simulateCheckoutRoute } from '../app/api/checkout/simulate/route.ts';
import {
  GET as devAccountGetRoute,
  POST as devAccountPostRoute,
} from '../app/api/dev-account/route.ts';
import {
  bagItemKey,
  lineTotal,
  orderTotals,
  readBagSnapshot,
  updateBag,
  variantCapacity,
} from '../lib/bag.ts';
import { products } from '../lib/catalogue.ts';
import {
  checkoutConfiguration,
  normalizeTanzaniaPhone,
  quoteDelivery,
  validateDraft,
} from '../lib/checkout/model.ts';
import { configuredItem, printSelection, productSelection } from '../lib/product-configuration.ts';
import { cleanSearch, isRecentSearch, normalizeSearch, searchProducts } from '../lib/search.ts';
import {
  catalogueMatches,
  filterOptions,
  readSelections,
  resolveScope,
  scopedProducts,
} from '../lib/shop.ts';

describe('@jerseytz/storefront — bag, configuration, search & checkout unit suite', () => {
  const argentina = products.find(p => p.id === 'argentina')!;
  const barcelona = products.find(p => p.id === 'barcelona')!;

  it('distinguishes plain vs personalized jersey lines and enforces variant capacity & orderLimit', () => {
    const sel = productSelection(argentina, 'standard', 'M');
    const plain = configuredItem(argentina, 'standard', sel, 2, argentina.images[0]);
    const printed = configuredItem(argentina, 'standard', sel, 1, argentina.images[0], {
      mode: 'custom',
      name: 'MESSI',
      number: '10',
      fee: 5000,
    });

    expect(plain).toBeDefined();
    expect(printed).toBeDefined();
    expect(bagItemKey(plain!)).not.toBe(bagItemKey(printed!));
    expect(lineTotal(plain!)).toBe(130000);
    expect(lineTotal(printed!)).toBe(70000);

    let bag = updateBag([], plain!)!;
    expect(bag).toHaveLength(1);
    bag = updateBag(bag, printed!)!;
    expect(bag).toHaveLength(2);

    // Same SKU/variant shares physical variantCapacity across plain + printed lines
    expect(variantCapacity(bag, plain!)).toBe(7); // 10 orderLimit - (2 + 1)
    expect(updateBag(bag, { ...plain!, quantity: 8 })).toBeUndefined();

    const totals = orderTotals(bag, { discount: 10000, delivery: 5000 });
    expect(totals).toEqual({
      merchandise: 195000,
      personalization: 5000,
      quantity: 3,
      subtotal: 200000,
      discount: 10000,
      delivery: 5000,
      total: 195000,
    });
  });

  it('restores valid guest bag snapshots and drops tampered/unavailable items safely', () => {
    const sel = productSelection(barcelona, 'standard', 'L');
    const validItem = configuredItem(barcelona, 'standard', sel, 1, barcelona.images[0])!;
    const snapshot = JSON.stringify([
      validItem,
      { ...validItem, productId: 'non-existent-club' },
      { ...validItem, quantity: -2 },
      { ...validItem, image: 'https://evil.example/tracker.png' },
    ]);

    const restored = readBagSnapshot(snapshot, products);
    expect(restored.items).toHaveLength(1);
    expect(restored.items[0].productId).toBe('barcelona');
    expect(restored.items[0].unitPrice).toBe(barcelona.price);
    expect(restored.unavailable).toBe(3);
  });

  it('validates custom jersey printing rules and out-of-stock variant selection', () => {
    const outOfStockProduct = {
      ...argentina,
      variants: argentina.variants.map(v =>
        v.size === 'S' ? { ...v, inventory: 0 } : { ...v, inventory: 4 },
      ),
    };
    const sSel = productSelection(outOfStockProduct, 'standard', 'S');
    expect(sSel.inventory).toBe(0);

    const badPrint = printSelection(argentina.personalization, 'custom', '<script>', '10', '');
    expect(badPrint.printing).toBeUndefined();

    const okPrint = printSelection(argentina.personalization, 'custom', 'Msuva', '27', '');
    expect(okPrint.printing).toEqual({ mode: 'custom', name: 'Msuva', number: '27', fee: 5000 });
  });

  it('normalizes Swahili/English search terms, team aliases, and multi-facet shop filters', () => {
    expect(cleanSearch('  barcelona\u0000\n  jezi ')).toBe('barcelona jezi');
    expect(normalizeSearch('Timu ya Taifa!')).toBe('timu ya taifa');

    const barcaResults = searchProducts(products, 'blaugrana jezi');
    expect(barcaResults[0]?.id).toBe('barcelona');

    const ujerumaniResults = searchProducts(products, 'ujerumani');
    expect(ujerumaniResults[0]?.id).toBe('germany');

    expect(isRecentSearch('barcelona', products)).toBe(true);
    expect(isRecentSearch('amina@example.com 0712345678', products)).toBe(false);

    const clubScope = resolveScope(['club-jerseys'])!;
    const clubItems = scopedProducts(clubScope);
    expect(clubItems.every(p => p.category === 'club')).toBe(true);

    const opts = filterOptions(clubScope);
    const selected = readSelections(new URLSearchParams('league=la-liga&sort=price-desc'), opts);
    const { results } = catalogueMatches(clubItems, selected);
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(p => p.league === 'la-liga')).toBe(true);
  });

  it('validates Tanzania checkout contact, address hierarchy, and regional delivery quotes', () => {
    expect(normalizeTanzaniaPhone('0755 123 456')).toBe('+255755123456');
    const draftErrors = validateDraft(
      {
        firstName: 'Kelvin',
        lastName: 'Nyerere',
        phone: '0755123456',
        email: 'kelvin@example.co.tz',
        region: '07',
        district: '07-02',
        ward: '',
        street: 'Samora Avenue',
        building: 'JM Mall',
        landmark: 'Posta',
        instructions: '',
      },
      true,
    );
    expect(Object.keys(draftErrors)).toHaveLength(0);

    const quote = quoteDelivery(
      checkoutConfiguration.delivery[0],
      { region: '07', district: '07-02' },
      70000,
    );
    expect(quote).toEqual({
      status: 'quoted',
      amount: 5000,
      estimate: 'Same day – 1 business day',
    });
  });
});

describe('@jerseytz/storefront — API security & fail-closed regression suite', () => {
  it('rejects cross-origin POST mutations with HTTP 403', async () => {
    const req = (url: string) =>
      new Request(url, {
        method: 'POST',
        headers: {
          origin: 'https://malicious.example',
          'content-type': 'application/json',
        },
        body: JSON.stringify({}),
      });

    expect(
      (await evaluateDiscountsRoute(req('http://127.0.0.1:3000/api/discounts/evaluate'))).status,
    ).toBe(403);
  });

  it('disables dev-only account, simulated checkout, and newsletter endpoints when NODE_ENV=production', async () => {
    const originalEnv = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    delete process.env.JERSEYTZ_SIMULATE_PAYMENTS;
    try {
      const getRes = await devAccountGetRoute(new Request('http://127.0.0.1:3000/api/dev-account'));
      expect(getRes.status).toBe(404);

      const postDevRes = await devAccountPostRoute(
        new Request('http://127.0.0.1:3000/api/dev-account', {
          method: 'POST',
          headers: { origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'support-create' }),
        }),
      );
      expect(postDevRes.status).toBe(404);

      const simRes = await simulateCheckoutRoute(
        new Request('http://127.0.0.1:3000/api/checkout/simulate', {
          method: 'POST',
          headers: { origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' },
          body: JSON.stringify({}),
        }),
      );
      expect(simRes.status).toBe(404);

      const newsRes = await newsletterRoute(
        new Request('http://127.0.0.1:3000/api/newsletter/subscribe', {
          method: 'POST',
          headers: { origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'fan@example.co.tz', explicitConsent: true }),
        }),
      );
      expect(newsRes.status).toBe(503);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;
    }
  });
});
