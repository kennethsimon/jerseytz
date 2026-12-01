import type { Metadata } from 'next';
import { ZonesListing } from '../../../../../components/delivery/ZonesAndRatesViews';
import { readDeliveryWorkspace } from '../../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Delivery zones' };

export default async function ZonesPage() {
  const { delivery } = await readDeliveryWorkspace();
  return <ZonesListing initialDelivery={delivery} />;
}
