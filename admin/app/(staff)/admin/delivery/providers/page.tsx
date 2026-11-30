import type { Metadata } from 'next';
import { ProvidersView } from '../../../../../components/delivery/DeliveryViews';
import { readDeliveryWorkspace } from '../../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Delivery providers' };

export default async function ProvidersPage() {
  const { delivery } = await readDeliveryWorkspace();
  return <ProvidersView initialDelivery={delivery} />;
}
