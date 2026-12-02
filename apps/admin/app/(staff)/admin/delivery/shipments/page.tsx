import {
  LiveCommerceWorkspace,
  type LiveRecord,
} from '../../../../../components/orders/LiveCommerceWorkspace';
import { readCommerceAdmin } from '../../../../../lib/orders/backend';
import type { Metadata } from 'next';
import { DeliveryShipmentsView } from '../../../../../components/delivery/DeliveryViews';
import { readDeliveryWorkspace } from '../../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Shipments' };

export default async function ShipmentsPage() {
  const live = await readCommerceAdmin<LiveRecord[]>('shipments');
  if (live.live)
    return <LiveCommerceWorkspace area="shipments" records={live.value ?? []} error={live.error} />;
  const { delivery, orders } = await readDeliveryWorkspace();
  return (
    <DeliveryShipmentsView initialDelivery={delivery} initialOrders={orders} heading="Shipments" />
  );
}
