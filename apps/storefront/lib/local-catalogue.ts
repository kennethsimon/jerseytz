import type { paths } from '@jerseytz/api-client/schema';
import type { PublishedCatalogue } from '@jerseytz/contracts';
import { cache } from 'react';
import { connection } from 'next/server';
import {
  localInventoryRepository,
  localRepository,
  localSettingsRepository,
  publishedCatalogue,
  resolveDevDataDirectory,
} from '@jerseytz/dev-persistence';

export const storefrontCatalogueDirectory = () => resolveDevDataDirectory();

export const usesCatalogueApi = () =>
  process.env.NODE_ENV === 'production' || process.env.JERSEYTZ_CATALOGUE_SOURCE === 'api';

export const catalogueApiBase = () =>
  (
    process.env.INTERNAL_API_BASE_URL ||
    process.env.JERSEYTZ_API_URL ||
    'http://127.0.0.1:3002'
  ).replace(/\/+$/, '');

const unavailable: PublishedCatalogue = {
  revision: -1,
  products: [],
  collections: [],
  leagues: [],
  brands: [],
  teams: [],
  aliases: {},
};

export const readStoreCatalogue = cache(async () => {
  if (usesCatalogueApi()) {
    await connection();
    try {
      const path = '/api/v1/catalogue/storefront-bundle' satisfies keyof paths;
      const response = await fetch(catalogueApiBase() + path, {
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) return unavailable;
      const catalogue = (await response.json()) as PublishedCatalogue;
      return Array.isArray(catalogue.products) && typeof catalogue.revision === 'number'
        ? catalogue
        : unavailable;
    } catch {
      return unavailable;
    }
  }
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
