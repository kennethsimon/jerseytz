import 'server-only';
import { cache } from 'react';
import { requireAdminPreview } from '../access';
import { catalogueDirectory, localRepository } from '../catalogue/repository';
import { localDiscountsRepository } from '../discounts/repository';
import { localMarketingRepository } from '../marketing/repository';
import { localOrdersRepository } from '../orders/repository';
import { localStorefrontRepository } from './repository';

export const storefrontCmsRepo = () => localStorefrontRepository(catalogueDirectory(process.cwd()));

export const readAdminStorefrontBundle = cache(async () => {
  const access = requireAdminPreview('cms:read');
  const dir = catalogueDirectory(process.cwd());
  const [catalogue, storefront, marketing, discounts, orders] = await Promise.all([
    localRepository(dir).read(),
    localStorefrontRepository(dir).read(),
    localMarketingRepository(dir).read(),
    localDiscountsRepository(dir).read(),
    localOrdersRepository(dir).read(),
  ]);
  return { access, catalogue, storefront, marketing, discounts, orders };
});
