import {
  LiveCommerceRates,
  type CommerceRate,
} from '../../../../../components/delivery/LiveCommerceRates';
import { readCommerceAdmin } from '../../../../../lib/orders/backend';
import type { Metadata } from 'next';
import { RatesAndTesterView } from '../../../../../components/delivery/ZonesAndRatesViews';
import { readDeliveryWorkspace } from '../../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Delivery rates' };

export default async function RatesPage() {
  const live = await readCommerceAdmin<CommerceRate[]>('delivery/commerce-rates');
  if (live.live) return <LiveCommerceRates rates={live.value ?? []} error={live.error} />;
  const { delivery } = await readDeliveryWorkspace();
  return <RatesAndTesterView initialDelivery={delivery} />;
}
