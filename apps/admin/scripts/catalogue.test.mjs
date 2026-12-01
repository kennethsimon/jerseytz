import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  collectionProducts,
  freshProduct,
  initialCatalogue,
  inventory,
  slugify,
} from '../lib/catalogue/model.ts';
import { publishedCatalogue } from '../lib/catalogue/public.ts';
import { CatalogueError, localRepository, readMedia, saveMedia } from '../lib/catalogue/repository.ts';
import { deletionReason, validateCatalogue } from '../lib/catalogue/validate.ts';

const minimalPng = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0,
  13, 73, 68, 65, 84, 120, 156, 99, 248, 15, 4, 0, 9, 251, 3, 253,
  167, 152, 232, 179, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

test('initial catalogue preserves storefront fixtures, unverified stock, and TZS 5,000 printing fee', () => {
  const data = initialCatalogue();
  assert.equal(data.revision, 0);
  assert.equal(data.products.length, 8);
  assert.equal(data.collections.length, 4);
  assert.equal(data.leagues.length, 6);
  assert.equal(data.brands.length, 9);
  assert.equal(validateCatalogue(data), undefined);

  for (const product of data.products) {
    assert.equal(inventory(product).status, 'unverified');
    assert.equal(product.personalization.enabled, true);
    assert.equal(product.personalization.fee, 5000);
  }
});

test('validation enforces publication readiness, pricing, SKU uniqueness, and team-category alignment', () => {
  const data = initialCatalogue();
  const draft = freshProduct('simba-home-26');
  draft.name = 'Simba SC 2025/26 Home';
  draft.slug = slugify(draft.name);
  draft.category = 'club';
  draft.status = 'active';
  data.products.push(draft);

  // Missing required fields cannot be published
  assert.match(validateCatalogue(data) ?? '', /Before publishing/);

  // Complete product details, add a club team and variants
  data.teams.push({
    id: 'simba-sc', slug: 'simba-sc', name: 'Simba SC', shortName: 'Simba', type: 'club',
    country: 'Tanzania', leagueId: 'tanzania-premier-league', primaryColour: '#E60032',
    secondaryColour: '#FFFFFF', description: 'Dar es Salaam club.', status: 'active', updatedAt: null,
  });
  draft.description = 'Official 2025/26 Simba SC home jersey.';
  draft.season = '2025/26';
  draft.edition = 'Stadium home jersey';
  draft.teamId = 'simba-sc';
  draft.brandId = 'nike';
  draft.price = 55000;
  draft.compareAtPrice = 50000; // invalid: <= price
  draft.variants = [
    { id: 'simba-m', size: 'M', sku: 'SIMBA-2526-M', barcode: '', price: null, quantity: 12, threshold: 4, tracked: true, active: true },
  ];
  assert.match(validateCatalogue(data) ?? '', /Compare-at price/);

  draft.compareAtPrice = 65000;
  assert.equal(validateCatalogue(data), undefined);

  // Duplicate SKU across products is rejected
  draft.variants[0].sku = data.products[0].variants[0].sku;
  assert.match(validateCatalogue(data) ?? '', /SKU/);
  draft.variants[0].sku = 'SIMBA-2526-M';

  // Mismatched team type (national team on club product) is rejected
  draft.teamId = 'argentina';
  assert.match(validateCatalogue(data) ?? '', /team type/i);
});

test('automated and manual collections derive membership from shared records', () => {
  const data = initialCatalogue();
  data.collections.push({
    id: 'adidas-70k', slug: 'adidas-70k', name: 'Premium adidas', description: 'adidas kits >= 70k TZS',
    status: 'active', updatedAt: null, type: 'automated', match: 'all', productIds: [],
    conditions: [
      { field: 'brand', operator: 'is', value: 'adidas' },
      { field: 'price', operator: 'at-least', value: '70000' },
    ],
    visible: true, order: 10, seoTitle: '', seoDescription: '',
  });
  const automated = data.collections.at(-1);
  assert.deepEqual(collectionProducts(automated, data).map(p => p.id), ['real-madrid']);

  // Updating product price dynamically updates automated membership
  const bayern = data.products.find(p => p.id === 'bayern');
  bayern.price = 75000;
  assert.deepEqual(collectionProducts(automated, data).map(p => p.id).sort(), ['bayern', 'real-madrid']);
});

test('dependency-aware deletion blocks active and referenced entities', () => {
  const data = initialCatalogue();
  // Active product cannot be deleted directly
  assert.match(deletionReason(data, 'products', 'argentina') ?? '', /Archive/);
  // Referenced team cannot be deleted
  assert.match(deletionReason(data, 'teams', 'barcelona') ?? '', /Reassign products/);
  // Referenced brand cannot be deleted
  assert.match(deletionReason(data, 'brands', 'adidas') ?? '', /Reassign products/);
  // Referenced league cannot be deleted
  assert.match(deletionReason(data, 'leagues', 'la-liga') ?? '', /Reassign teams/);

  // Archiving an unreferenced product permits deletion
  const draft = freshProduct('temp-kit');
  draft.name = 'Temp Kit';
  draft.slug = 'temp-kit';
  draft.status = 'archived';
  data.products.push(draft);
  assert.equal(deletionReason(data, 'products', 'temp-kit'), undefined);
});

test('local repository persists changes, increments revision, enforces optimistic locking, and stores validated media', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jerseytz-catalogue-'));
  try {
    const repo = localRepository(dir);
    const initial = await repo.read();
    assert.equal(initial.revision, 0);

    // Media upload validates magic bytes and deduplicates by SHA-256
    await assert.rejects(() => saveMedia(dir, new Uint8Array([1, 2, 3, 4])), CatalogueError);
    const key = await saveMedia(dir, minimalPng);
    assert.match(key, /^[0-9a-f]{64}\.png$/);
    const keyAgain = await saveMedia(dir, minimalPng);
    assert.equal(keyAgain, key);

    const mediaResponse = await readMedia(dir, key);
    assert.equal(mediaResponse?.headers.get('Content-Type'), 'image/png');
    assert.equal(mediaResponse?.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.match(mediaResponse?.headers.get('Content-Security-Policy') ?? '', /sandbox/);

    // Save a new published product with uploaded media and tracked stock
    const next = structuredClone(initial);
    const created = freshProduct('taifa-stars-26');
    created.name = 'Taifa Stars 2026 Home';
    created.slug = 'taifa-stars-26';
    created.category = 'national';
    created.description = 'Tanzania national team home jersey.';
    created.season = '2026';
    created.edition = 'Stadium home jersey';
    created.brandId = 'macron';
    created.price = 60000;
    created.status = 'active';
    created.visible = true;
    created.media = [{ key, alt: 'Taifa Stars home front' }];
    created.personalization = {
      enabled: true, allowName: true, allowNumber: false, fee: 7500,
      maxNameLength: 12, minNumber: 1, maxNumber: 99, instructions: 'Name only.',
    };
    created.variants = [
      { id: 'tz-m', size: 'M', sku: 'TZ-26-M', barcode: '', price: null, quantity: 8, threshold: 3, tracked: true, active: true },
      { id: 'tz-l', size: 'L', sku: 'TZ-26-L', barcode: '', price: 62000, quantity: 0, threshold: 3, tracked: true, active: true },
    ];
    next.teams.push({
      id: 'tanzania', slug: 'tanzania', name: 'Tanzania', shortName: 'TZ', type: 'national',
      country: 'Tanzania', leagueId: '', primaryColour: '#1EB53A', secondaryColour: '#00A3DD',
      description: 'Taifa Stars', status: 'active', updatedAt: null,
    });
    created.teamId = 'tanzania';
    next.products.push(created);

    const saved = await repo.save(0, next);
    assert.equal(saved.revision, 1);

    // Stale revision fails with 409 Conflict
    await assert.rejects(
      () => repo.save(0, next),
      error => error instanceof CatalogueError && error.status === 409,
    );

    // Reload from disk verifies persistence and storefront projection
    const reloaded = await repo.read();
    assert.equal(reloaded.revision, 1);
    const pub = publishedCatalogue(reloaded);
    const liveProduct = pub.products.find(p => p.id === 'taifa-stars-26');
    assert.ok(liveProduct);
    assert.deepEqual(liveProduct.images, [`/catalogue-media/${key}`]);
    assert.deepEqual(liveProduct.availableSizes, ['M']); // L is out of stock (qty 0)
    assert.equal(liveProduct.personalization?.fee, 7500);
    assert.equal(liveProduct.personalization?.allowNumber, false);

    // Archiving removes the product from published storefront catalogue
    const archived = structuredClone(reloaded);
    archived.products.find(p => p.id === 'taifa-stars-26').status = 'archived';
    const savedArchived = await repo.save(1, archived);
    assert.equal(publishedCatalogue(savedArchived).products.some(p => p.id === 'taifa-stars-26'), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
