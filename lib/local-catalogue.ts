import { cache } from 'react';
import { join } from 'node:path';
import { connection } from 'next/server';
import { catalogueDirectory, localRepository } from '../admin/lib/catalogue/repository';
import { publishedCatalogue } from '../admin/lib/catalogue/public';

export const storefrontCatalogueDirectory = () => catalogueDirectory(join(process.cwd(), 'admin'));

export const readStoreCatalogue = cache(async () => {
  if (process.env.NODE_ENV !== 'development') return undefined;
  await connection();
  const data = await localRepository(storefrontCatalogueDirectory()).read();
  return data.revision ? publishedCatalogue(data) : undefined;
});
