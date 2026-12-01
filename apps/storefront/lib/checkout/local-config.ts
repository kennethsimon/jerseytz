import 'server-only';
import { storefrontCatalogueDirectory } from '../local-catalogue';
import { localDeliveryRepository } from '../../../admin/lib/delivery/repository';
import { localPaymentsRepository } from '../../../admin/lib/payments/repository';
import { localSettingsRepository } from '../../../admin/lib/settings/repository';
import {
  checkoutConfiguration,
  type CheckoutConfiguration,
  type DeliveryMethod,
  type DeliveryRate,
  type MobileMoneyProvider,
  type PaymentMethod,
} from './model';
import { districtsFor, regions } from './tanzania';

const norm = (value: string) => value.trim().toLowerCase();

function buildDeliveryMethodsFromAdmin(deliveryState: Awaited<ReturnType<ReturnType<typeof localDeliveryRepository>['read']>>): DeliveryMethod[] {
  const activeZones = deliveryState.zones.filter(z => z.active);
  const activeRates = deliveryState.rates.filter(r => r.active && activeZones.some(z => z.id === r.zoneId));
  if (!activeRates.length) return [...checkoutConfiguration.delivery];

  const regionIdByName = new Map(regions.map(r => [norm(r.label), r.id]));
  const districtIdsByName = new Map<string, string[]>();
  for (const r of regions) {
    for (const d of districtsFor(r.id)) {
      const list = districtIdsByName.get(norm(d.label)) ?? [];
      list.push(d.id);
      districtIdsByName.set(norm(d.label), list);
    }
  }

  const methodsByName = new Map<string, {
    id: string;
    label: string;
    districtRates: Record<string, DeliveryRate>;
    regionRates: Record<string, DeliveryRate>;
    defaultRate?: DeliveryRate;
    hasCountryFallback: boolean;
    supportedRegions: Set<string>;
  }>();

  // Sort zones lowest-to-highest priority so higher priority zones overwrite lower ones
  const orderedZones = [...activeZones].sort((a, b) => a.priority - b.priority);
  for (const zone of orderedZones) {
    const zoneRates = activeRates.filter(r => r.zoneId === zone.id);
    const byMethod = new Map<string, typeof zoneRates>();
    for (const r of zoneRates) {
      const key = r.method.trim() || 'Standard delivery';
      const arr = byMethod.get(key) ?? [];
      arr.push(r);
      byMethod.set(key, arr);
    }

    for (const [methodLabel, rates] of byMethod) {
      const methodKey = norm(methodLabel).replace(/[^a-z0-9]+/g, '-');
      let entry = methodsByName.get(methodKey);
      if (!entry) {
        entry = {
          id: methodKey,
          label: methodLabel,
          districtRates: {},
          regionRates: {},
          hasCountryFallback: false,
          supportedRegions: new Set(),
        };
        methodsByName.set(methodKey, entry);
      }

      const baseRate = rates.find(r => r.rateType !== 'free' && (r.minOrderValue === null || r.minOrderValue === 0))
        ?? rates.find(r => r.rateType === 'free' && (r.minOrderValue === null || r.minOrderValue === 0))
        ?? rates[0];
      const freeTier = rates.find(r => r.rateType === 'free' && r.minOrderValue !== null && r.minOrderValue > 0);
      const mappedRate: DeliveryRate = {
        amount: baseRate.rateType === 'free' ? 0 : baseRate.amount,
        estimate: baseRate.estimate || undefined,
        ...(freeTier?.minOrderValue ? { freeAbove: freeTier.minOrderValue } : {}),
      };

      if (zone.scope === 'country') {
        entry.defaultRate = mappedRate;
        entry.hasCountryFallback = true;
      } else if (zone.scope === 'regions') {
        for (const rName of zone.regions) {
          const rId = regionIdByName.get(norm(rName)) ?? (regions.some(r => r.id === rName) ? rName : undefined);
          if (rId) {
            entry.regionRates[rId] = mappedRate;
            entry.supportedRegions.add(rId);
          }
        }
      } else if (zone.scope === 'districts') {
        for (const dName of zone.districts) {
          const ids = districtIdsByName.get(norm(dName)) ?? [];
          for (const dId of ids) {
            entry.districtRates[dId] = mappedRate;
            entry.supportedRegions.add(dId.split('-')[0]);
          }
        }
      }
    }
  }

  const delivery: DeliveryMethod[] = [];
  for (const entry of methodsByName.values()) {
    delivery.push({
      id: entry.id,
      label: entry.label,
      kind: 'home',
      ...(Object.keys(entry.districtRates).length ? { districtRates: entry.districtRates } : {}),
      ...(Object.keys(entry.regionRates).length ? { regionRates: entry.regionRates } : {}),
      ...(entry.defaultRate ? { defaultRate: entry.defaultRate } : {}),
      ...(!entry.hasCountryFallback && entry.supportedRegions.size ? { supportedRegions: [...entry.supportedRegions] } : {}),
    });
  }

  if (deliveryState.settings.pickupEnabled && deliveryState.settings.pickupLocation) {
    delivery.push({
      id: 'pickup',
      label: 'Store pickup',
      kind: 'pickup',
      address: deliveryState.settings.pickupLocation,
      rate: { amount: 0, estimate: deliveryState.settings.pickupHours || undefined },
    });
  }

  return delivery.length ? delivery : [...checkoutConfiguration.delivery];
}

/**
 * Reads shared admin delivery & payment configuration in development mode
 * so storefront checkout reflects enabled methods and configured rates,
 * falling back to the default Tanzania configuration in static/preview builds.
 */
export async function readLocalCheckoutConfiguration(): Promise<CheckoutConfiguration> {
  if (process.env.NODE_ENV !== 'development') return checkoutConfiguration;
  const dir = storefrontCatalogueDirectory();
  const [deliveryState, paymentState, sysSettings] = await Promise.all([
    localDeliveryRepository(dir).read(),
    localPaymentsRepository(dir).read(),
    localSettingsRepository(dir).read(),
  ]);

  const rawDelivery = buildDeliveryMethodsFromAdmin(deliveryState);
  const pickupAllowed = sysSettings.features.customerPickup && sysSettings.checkout.customerPickupEnabled;
  const delivery = pickupAllowed ? rawDelivery : rawDelivery.filter(d => d.kind !== 'pickup');

  const payments: PaymentMethod[] = [];
  const mmProviders = paymentState.settings.methods
    .filter(m => m.enabled && ['m-pesa', 'mixx', 'airtel', 'halo'].includes(m.id))
    .map(m => m.id as MobileMoneyProvider);
  if (mmProviders.length) payments.push({ kind: 'mobile-money', providers: mmProviders });
  if (paymentState.settings.methods.some(m => m.id === 'card' && m.enabled)) {
    payments.push({ kind: 'card', networks: ['visa', 'mastercard'] });
  }
  if (paymentState.settings.cod.enabled && sysSettings.features.cashOnDelivery) {
    payments.push({ kind: 'cod' });
  }

  return {
    delivery: delivery.length ? delivery : checkoutConfiguration.delivery,
    payments: payments.length ? payments : checkoutConfiguration.payments,
    policy: {
      availabilityMode: sysSettings.maintenance.availabilityMode,
      availabilityMessage: sysSettings.maintenance.message,
      guestCheckoutEnabled: sysSettings.features.guestCheckout && sysSettings.checkout.guestCheckoutEnabled,
      requireEmail: sysSettings.checkout.requireEmail,
      requireWard: sysSettings.checkout.requireWard,
      allowOrderNotes: sysSettings.checkout.allowOrderNotes,
      requireTermsAcceptance: sysSettings.checkout.requireTermsAcceptance,
      showMarketingConsent: sysSettings.checkout.showMarketingConsent,
      discountCodesEnabled: sysSettings.features.discountCodes && sysSettings.checkout.discountCodesEnabled,
    },
  };
}
