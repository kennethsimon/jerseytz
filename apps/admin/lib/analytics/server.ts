import 'server-only';
import { cache } from 'react';
import { requireAdminPreview, type StaffPermission } from '../access';
import { catalogueDirectory, localRepository } from '../catalogue/repository';
import { localCustomersRepository } from '../customers/repository';
import { localDeliveryRepository } from '../delivery/repository';
import { localDiscountsRepository } from '../discounts/repository';
import { localInventoryRepository } from '../inventory/repository';
import { localMarketingRepository } from '../marketing/repository';
import { localOrdersRepository } from '../orders/repository';
import { localPaymentsRepository } from '../payments/repository';
import { localStorefrontRepository } from '../storefront/repository';
import { buildFullAnalyticsReport, type AnalyticsDataset } from './engine';
import { parseAnalyticsFilters } from './metrics';
import { buildFilterOptions } from './options';
import { localReportsRepository } from './repository';

export const readAdminAnalyticsDataset = cache(async (permission: StaffPermission = 'analytics:read'): Promise<AnalyticsDataset & { reportsState: Awaited<ReturnType<ReturnType<typeof localReportsRepository>['read']>> }> => {
  requireAdminPreview(permission);
  const dir = catalogueDirectory(process.cwd());
  const catalogue = await localRepository(dir).read();
  const [inventory, orders, customers, payments, delivery, discounts, marketing, storefront, reportsState] = await Promise.all([
    localInventoryRepository(dir).read(catalogue),
    localOrdersRepository(dir).read(),
    localCustomersRepository(dir).read(),
    localPaymentsRepository(dir).read(),
    localDeliveryRepository(dir).read(),
    localDiscountsRepository(dir).read(),
    localMarketingRepository(dir).read(),
    localStorefrontRepository(dir).read(),
    localReportsRepository(dir).read(),
  ]);
  return { catalogue, inventory, orders, customers, payments, delivery, discounts, marketing, storefront, reportsState };
});

export async function loadAnalyticsWorkspaceBundle(
  searchParamsPromise: Promise<Record<string, string | string[] | undefined>>,
  permission: StaffPermission = 'analytics:read',
) {
  const [rawParams, dataset] = await Promise.all([
    searchParamsPromise,
    readAdminAnalyticsDataset(permission),
  ]);
  const parsed = parseAnalyticsFilters(rawParams);
  if (!rawParams.range && !rawParams.preset) {
    parsed.preset = dataset.reportsState.settings.defaultDatePreset;
  }
  const slowParam = typeof rawParams.slowDays === 'string' ? Number(rawParams.slowDays) : NaN;
  const slowMovingDays = Number.isFinite(slowParam) && slowParam >= 7 && slowParam <= 365
    ? Math.round(slowParam)
    : dataset.reportsState.settings.slowMovingDays;

  const report = buildFullAnalyticsReport(dataset, parsed, { slowMovingDays });
  const options = buildFilterOptions(dataset);
  const hasLiveOrders = dataset.orders.orders.length > 0;
  return { report, options, hasLiveOrders, slowMovingDays, dataset };
}

export function readPostHogServerStatus() {
  const publicKey = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim() ?? '';
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() ?? '';
  const configured = Boolean(publicKey && host && /^https?:\/\//.test(host));
  return {
    configured,
    host: configured ? host : null,
    sessionReplayEnabled: false,
  };
}
