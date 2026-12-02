import { PrismaClient } from '@prisma/client';

export async function seedBrowserCatalogueFixture(databaseUrl: string) {
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    await prisma.$transaction(async tx => {
      const location = await tx.inventoryLocation.upsert({
        where: { id: 'e2e-catalogue-warehouse' },
        update: {},
        create: { id: 'e2e-catalogue-warehouse', code: 'E2E-WH', name: 'Browser Test Warehouse' },
      });
      await tx.commerceDeliveryRate.upsert({
        where: {
          region_district_name: { region: '07', district: '', name: 'Browser delivery' },
        },
        update: {},
        create: { region: '07', name: 'Browser delivery', amountTzs: 5000 },
      });
      const media = await tx.mediaAsset.upsert({
        where: { storageKey: 'test-fixtures/argentina.webp' },
        update: {},
        create: {
          storageProvider: 'static-migrated',
          storageKey: 'test-fixtures/argentina.webp',
          publicPath: '/images/products/argentina.webp',
          originalFilename: 'argentina.webp',
          mimeType: 'image/webp',
          byteSize: 1,
          status: 'ready',
        },
      });
      await tx.product.upsert({
        where: { id: 'e2e-argentina' },
        update: {},
        create: {
          id: 'e2e-argentina',
          slug: 'argentina',
          name: 'Argentina Home Jersey',
          category: 'national',
          country: 'Argentina',
          seasonLabel: '2026',
          basePriceTzs: 45000,
          status: 'active',
          publishedAt: new Date(),
          featured: true,
          media: { create: { mediaAssetId: media.id, mediaKey: media.publicPath } },
          personalization: { create: { enabled: true } },
          variants: {
            create: {
              id: 'e2e-argentina-m',
              sku: 'E2E-ARG-M',
              size: 'M',
              tracked: true,
              balances: { create: { locationId: location.id, onHand: 10, verified: true } },
            },
          },
        },
      });
    });
  } finally {
    await prisma.$disconnect();
  }
}
