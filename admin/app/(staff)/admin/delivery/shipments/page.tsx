import type { Metadata } from 'next';
import { DeliveryShipmentsView } from '../../../../../components/delivery/DeliveryViews';
import { readDeliveryWorkspace } from '../../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Shipments' };

export default async function ShipmentsPage() {
  const { delivery, orders } = await readDeliveryWorkspace();
  return <DeliveryShipmentsView initialDelivery={delivery} initialOrders={orders} heading="Shipments" />;
}
