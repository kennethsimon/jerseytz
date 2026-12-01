import type { Metadata } from 'next';
import { DeliverySettingsView } from '../../../../../components/delivery/DeliveryViews';
import { readDeliveryWorkspace } from '../../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Delivery settings' };

export default async function DeliverySettingsPage() {
  const { delivery } = await readDeliveryWorkspace();
  return <DeliverySettingsView initialDelivery={delivery} />;
}
