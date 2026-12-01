import type { Metadata } from 'next';
import { RatesAndTesterView } from '../../../../../components/delivery/ZonesAndRatesViews';
import { readDeliveryWorkspace } from '../../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Delivery rates' };

export default async function RatesPage() {
  const { delivery } = await readDeliveryWorkspace();
  return <RatesAndTesterView initialDelivery={delivery} />;
}
