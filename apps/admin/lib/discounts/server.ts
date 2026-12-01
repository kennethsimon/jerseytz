import 'server-only';
import { cache } from 'react';
import { requireAdminPreview } from '../access';
import { catalogueDirectory, localRepository } from '../catalogue/repository';
import { localCustomersRepository } from '../customers/repository';
import { localDiscountsRepository } from './repository';

export const discountsRepo = () => localDiscountsRepository(catalogueDirectory(process.cwd()));

export const readAdminDiscountsBundle = cache(async () => {
  const access = requireAdminPreview('marketing:read');
  const dir = catalogueDirectory(process.cwd());
  const [catalogue, discounts, customers] = await Promise.all([
    localRepository(dir).read(),
    localDiscountsRepository(dir).read(),
    localCustomersRepository(dir).read(),
  ]);
  return { access, catalogue, discounts, customers };
});
