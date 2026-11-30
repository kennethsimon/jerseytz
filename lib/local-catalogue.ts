import { cache } from 'react';
import { join } from 'node:path';
import { connection } from 'next/server';
import { catalogueDirectory, localRepository } from '../admin/lib/catalogue/repository';
import { publishedCatalogue } from '../admin/lib/catalogue/public';
import { localInventoryRepository } from '../admin/lib/inventory/repository';

export const storefrontCatalogueDirectory = () => catalogueDirectory(join(process.cwd(), 'admin'));

export const readStoreCatalogue = cache(async () => {
  if (process.env.NODE_ENV !== 'development') return undefined;
  await connection();
  const dir = storefrontCatalogueDirectory();
  const data = await localRepository(dir).read();
  const inv = await localInventoryRepository(dir).read(data);
  return data.revision || inv.revision ? publishedCatalogue(data, inv) : undefined;
});
