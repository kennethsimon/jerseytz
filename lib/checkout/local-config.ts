import 'server-only';
import { storefrontCatalogueDirectory } from '../local-catalogue';
import { localDeliveryRepository } from '../../admin/lib/delivery/repository';
import { localPaymentsRepository } from '../../admin/lib/payments/repository';
import type { CheckoutConfiguration, DeliveryMethod, MobileMoneyProvider, PaymentMethod } from './model';

/**
 * Reads shared admin delivery & payment configuration in development mode
 * so storefront checkout reflects enabled methods and configured rates without hardcoding.
 */
export async function readLocalCheckoutConfiguration(): Promise<CheckoutConfiguration> {
  if (process.env.NODE_ENV !== 'development') return { delivery: [], payments: [] };
  const dir = storefrontCatalogueDirectory();
  const [deliveryState, paymentState] = await Promise.all([
    localDeliveryRepository(dir).read(),
    localPaymentsRepository(dir).read(),
  ]);

  const delivery: DeliveryMethod[] = [];
  const activeZones = deliveryState.zones.filter(z => z.active);
  for (const rate of deliveryState.rates.filter(r => r.active)) {
    const zone = activeZones.find(z => z.id === rate.zoneId);
    if (!zone) continue;
    delivery.push({
      id: rate.id,
      label: `${rate.name} (${zone.name})`,
      kind: 'home',
      defaultRate: { amount: rate.rateType === 'free' ? 0 : rate.amount, estimate: rate.estimate || undefined },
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

  const payments: PaymentMethod[] = [];
  const mmProviders = paymentState.settings.methods
    .filter(m => m.enabled && ['m-pesa', 'mixx', 'airtel', 'halo'].includes(m.id))
    .map(m => m.id as MobileMoneyProvider);
  if (mmProviders.length) payments.push({ kind: 'mobile-money', providers: mmProviders });
  if (paymentState.settings.methods.some(m => m.id === 'card' && m.enabled)) {
    payments.push({ kind: 'card', networks: ['visa', 'mastercard'] });
  }
  if (paymentState.settings.cod.enabled) {
    payments.push({ kind: 'cod' });
  }

  return { delivery, payments };
}
