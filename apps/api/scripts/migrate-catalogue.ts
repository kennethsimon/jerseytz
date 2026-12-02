import { readFile } from 'node:fs/promises';
import { PrismaClient, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { validateCollectionRule } from '@jerseytz/domain';

const handle = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]*$/i)
  .max(80);
const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(120);
const amount = z.number().int().min(0).max(1_000_000_000);
const status = z.enum(['draft', 'active', 'archived']);
const media = z.object({ key: z.string(), alt: z.string().max(300).default('') });
const entity = z.object({
  id: handle,
  slug,
  name: z.string().trim().min(1).max(160),
  description: z.string().default(''),
  status,
  image: media.optional(),
});
const sourceSchema = z.object({
  leagues: z.array(entity.extend({ country: z.string(), order: amount })),
  brands: z.array(entity.extend({ website: z.string(), order: amount, visible: z.boolean() })),
  teams: z.array(
    entity.extend({
      type: z.enum(['club', 'national']),
      country: z.string(),
      leagueId: z.string(),
      shortName: z.string(),
      primaryColour: z.string(),
      secondaryColour: z.string(),
    }),
  ),
  products: z.array(
    entity.extend({
      type: z.string(),
      category: z.enum(['club', 'national', 'retro', 'training']),
      jerseyType: z.string(),
      season: z.string().trim().min(1).max(40),
      edition: z.string(),
      visible: z.boolean(),
      price: amount,
      compareAtPrice: amount.nullable(),
      cost: amount.nullable(),
      teamId: z.string(),
      brandId: z.string(),
      shortDescription: z.string().max(500),
      fit: z.string(),
      material: z.string(),
      care: z.string(),
      tags: z.array(z.string()),
      featured: z.boolean().optional(),
      seoTitle: z.string(),
      seoDescription: z.string(),
      aliases: z.array(slug),
      media: z.array(media),
      variants: z.array(
        z.object({
          id: handle,
          sku: z.string().trim().min(1).max(80),
          size: z.enum(['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']),
          active: z.boolean(),
          tracked: z.boolean(),
          price: amount.nullable(),
          quantity: amount.nullable(),
          threshold: amount,
          barcode: z.string(),
        }),
      ),
      personalization: z.object({
        enabled: z.boolean(),
        allowName: z.boolean(),
        allowNumber: z.boolean(),
        fee: amount,
        maxNameLength: z.number().int().min(1).max(50),
        minNumber: amount.max(999),
        maxNumber: amount.max(999),
        instructions: z.string(),
      }),
    }),
  ),
  collections: z.array(
    entity.extend({
      type: z.enum(['manual', 'automated']),
      match: z.enum(['all', 'any']),
      visible: z.boolean(),
      order: amount,
      seoTitle: z.string(),
      seoDescription: z.string(),
      productIds: z.array(handle),
      comingSoon: z.boolean().optional(),
      conditions: z.array(
        z.object({
          field: z.enum([
            'category',
            'brand',
            'team',
            'league',
            'season',
            'jerseyType',
            'price',
            'tag',
          ]),
          operator: z.enum(['is', 'at-least', 'at-most']),
          value: z.string().min(1),
        }),
      ),
    }),
  ),
});

async function main() {
  const [source, ...flags] = process.argv.slice(2);
  if (!source || flags.some(flag => flag !== '--apply'))
    throw new Error('Usage: migrate-catalogue <catalogue.json> [--apply]');
  const data = sourceSchema.parse(JSON.parse(await readFile(source, 'utf8')));
  const apply = flags.includes('--apply');
  const ids = (list: { id: string }[]) => new Set(list.map(item => item.id));
  const distinct = (values: string[], field: string) => {
    if (new Set(values).size !== values.length) throw new Error(`Duplicate ${field} in source.`);
  };
  for (const [name, list] of Object.entries(data)) {
    distinct(
      list.map(row => row.slug),
      `${name} slug`,
    );
    distinct(
      list.map(row => row.id),
      `${name} ID`,
    );
  }
  distinct(
    data.products.flatMap(row => [row.slug, ...row.aliases]),
    'product URL',
  );
  distinct(
    data.products.flatMap(row => row.variants.map(variant => variant.sku.toUpperCase())),
    'variant SKU',
  );
  distinct(
    data.products.flatMap(row => row.variants.map(variant => variant.id)),
    'variant ID',
  );
  for (const team of data.teams)
    if (team.leagueId && (team.type !== 'club' || !ids(data.leagues).has(team.leagueId)))
      throw new Error(`Invalid league on team ${team.id}.`);
  for (const row of data.products) {
    distinct(
      row.variants.map(variant => variant.size),
      `variant sizes for ${row.id}`,
    );
    const team = data.teams.find(item => item.id === row.teamId);
    if (
      row.teamId &&
      (!team || (['club', 'national'].includes(row.category) && row.category !== team.type))
    )
      throw new Error(`Invalid team on product ${row.id}.`);
    if (row.brandId && !ids(data.brands).has(row.brandId))
      throw new Error(`Invalid brand on product ${row.id}.`);
    if (row.compareAtPrice !== null && row.compareAtPrice <= row.price)
      throw new Error(`Invalid compare-at price on ${row.id}.`);
    if (
      row.personalization.maxNumber < row.personalization.minNumber ||
      (row.personalization.enabled &&
        !row.personalization.allowName &&
        !row.personalization.allowNumber)
    )
      throw new Error(`Invalid personalization on ${row.id}.`);
  }
  for (const collection of data.collections) {
    distinct(collection.productIds, `product members for ${collection.id}`);
    if (collection.productIds.some(id => !ids(data.products).has(id)))
      throw new Error(`Missing collection member on ${collection.id}.`);
  }
  const variants = data.products.flatMap(row => row.variants);
  for (const collection of data.collections) {
    for (const rule of collection.conditions) {
      const checked = validateCollectionRule(rule);
      if (!checked.valid) throw new Error(`Collection ${collection.slug}: ${checked.error}`);
    }
  }
  const report = {
    mode: apply ? 'applied' : 'dry-run',
    products: data.products.length,
    variants: variants.length,
    teams: data.teams.length,
    leagues: data.leagues.length,
    brands: data.brands.length,
    collections: data.collections.length,
    mediaPendingReview:
      data.products.reduce((sum, row) => sum + row.media.length, 0) +
      [...data.teams, ...data.leagues, ...data.brands, ...data.collections].filter(row => row.image)
        .length,
    openingBalances: 0,
    unverifiedVariants: variants.length,
    ignoredLegacyQuantities: variants.filter(row => row.quantity !== null).length,
  };
  if (!apply) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  const prisma = new PrismaClient();
  try {
    await prisma.$transaction(
      async tx => {
        // This importer can only populate an empty catalogue. Never replace live records.
        if (
          (await tx.product.count()) ||
          (await tx.league.count()) ||
          (await tx.brand.count()) ||
          (await tx.team.count()) ||
          (await tx.collection.count())
        ) {
          throw new Error('Refusing to apply to a database with existing catalogue records.');
        }
        const base = ({ id, slug, name, description }: z.infer<typeof entity>) => ({
          id,
          slug,
          name,
          description,
        });
        await tx.league.createMany({
          data: data.leagues.map(row => ({
            ...base(row),
            country: row.country,
            displayOrder: row.order,
            status: row.status,
          })),
        });
        await tx.brand.createMany({
          data: data.brands.map(row => ({
            ...base(row),
            website: row.website,
            displayOrder: row.order,
            visible: row.visible,
            status: row.status,
          })),
        });
        await tx.team.createMany({
          data: data.teams.map(row => ({
            ...base(row),
            type: row.type,
            country: row.country,
            primaryLeagueId: row.leagueId || null,
            shortName: row.shortName,
            primaryColour: row.primaryColour,
            secondaryColour: row.secondaryColour,
            status: row.status,
          })),
        });
        for (const row of data.products) await importProduct(tx, row, base(row));
        for (const row of data.collections)
          await tx.collection.create({
            data: {
              ...base(row),
              type: row.type,
              matchMode: row.match,
              visible: row.visible,
              displayOrder: row.order,
              status: 'draft',
              seoTitle: row.seoTitle,
              seoDescription: row.seoDescription,
              comingSoon: row.comingSoon,
              products: {
                createMany: {
                  data: row.productIds.map((productId, position) => ({ productId, position })),
                },
              },
              rules: {
                createMany: {
                  data: row.conditions.map((condition, position) => ({ ...condition, position })),
                },
              },
            },
          });
      },
      { isolationLevel: 'Serializable', timeout: 30_000 },
    );
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

async function importProduct(
  tx: Prisma.TransactionClient,
  row: z.infer<typeof sourceSchema>['products'][number],
  base: { id: string; slug: string; name: string; description: string },
) {
  const { fee, ...printing } = row.personalization;
  await tx.product.create({
    data: {
      ...base,
      status: row.status === 'archived' ? 'archived' : 'draft',
      visible: row.visible,
      featured: row.featured,
      productType: row.type,
      category: row.category,
      jerseyType: row.jerseyType,
      seasonLabel: row.season,
      edition: row.edition,
      shortDescription: row.shortDescription,
      fit: row.fit,
      material: row.material,
      care: row.care,
      tags: row.tags,
      teamId: row.teamId || null,
      brandId: row.brandId || null,
      basePriceTzs: row.price,
      compareAtPriceTzs: row.compareAtPrice,
      costPriceTzs: row.cost,
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      variants: {
        createMany: {
          data: row.variants.map((variant, position) => ({
            id: variant.id,
            size: variant.size,
            sku: variant.sku.toUpperCase(),
            active: variant.active,
            tracked: variant.tracked,
            priceOverrideTzs: variant.price,
            lowStockThreshold: variant.threshold,
            barcode: variant.barcode,
            position,
          })),
        },
      },
      personalization: { create: { ...printing, surchargeTzs: fee } },
      slugRedirects: { createMany: { data: row.aliases.map(slug => ({ slug })) } },
    },
  });
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Catalogue import failed.');
  process.exitCode = 1;
});
