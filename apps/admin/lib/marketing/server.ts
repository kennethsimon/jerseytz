import 'server-only';
import { cache } from 'react';
import { requireAdminPreview } from '../access';
import { catalogueDirectory, localRepository } from '../catalogue/repository';
import { localCustomersRepository } from '../customers/repository';
import { localDiscountsRepository } from '../discounts/repository';
import { localOrdersRepository } from '../orders/repository';
import { localStorefrontRepository } from '../storefront/repository';
import { localMarketingRepository } from './repository';

export const marketingRepo = () => localMarketingRepository(catalogueDirectory(process.cwd()));

export const readAdminMarketingBundle = cache(async () => {
  const access = requireAdminPreview('marketing:read');
  const dir = catalogueDirectory(process.cwd());
  const [catalogue, marketing, discounts, customers, orders, storefront] = await Promise.all([
    localRepository(dir).read(),
    localMarketingRepository(dir).read(),
    localDiscountsRepository(dir).read(),
    localCustomersRepository(dir).read(),
    localOrdersRepository(dir).read(),
    localStorefrontRepository(dir).read(),
  ]);
  return { access, catalogue, marketing, discounts, customers, orders, storefront };
});
