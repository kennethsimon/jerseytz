import { cache } from 'react';
import { join } from 'node:path';
import { connection } from 'next/server';
import { catalogueDirectory, localRepository } from '../../admin/lib/catalogue/repository';
import { publishedCatalogue } from '../../admin/lib/catalogue/public';
import { localInventoryRepository } from '../../admin/lib/inventory/repository';
import { localSettingsRepository } from '../../admin/lib/settings/repository';

export const storefrontCatalogueDirectory = () => catalogueDirectory(join(process.cwd(), '..', 'admin'));

export const readStoreCatalogue = cache(async () => {
  if (process.env.NODE_ENV !== 'development') return undefined;
  await connection();
  const dir = storefrontCatalogueDirectory();
  const [data, settings] = await Promise.all([
    localRepository(dir).read(),
    localSettingsRepository(dir).read(),
  ]);
  const inv = await localInventoryRepository(dir).read(data);
  if (!data.revision && !inv.revision && !settings.revision) return undefined;
  return publishedCatalogue(data, inv, {
    enabled: settings.features.personalization && settings.personalization.enabled,
    maxNameLength: settings.personalization.maxNameLength,
    minNumber: settings.personalization.minNumber,
    maxNumber: settings.personalization.maxNumber,
  });
});
