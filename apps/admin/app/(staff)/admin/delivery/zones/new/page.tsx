import type { Metadata } from 'next';
import { ZoneForm } from '../../../../../../components/delivery/ZonesAndRatesViews';
import { readDeliveryWorkspace } from '../../../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Create delivery zone' };

export default async function NewZonePage() {
  const { delivery } = await readDeliveryWorkspace();
  return <ZoneForm initialDelivery={delivery} />;
}
