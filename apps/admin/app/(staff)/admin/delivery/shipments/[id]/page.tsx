import {
  LiveCommerceWorkspace,
  type LiveRecord,
} from '../../../../../../components/orders/LiveCommerceWorkspace';
import { readCommerceAdmin } from '../../../../../../lib/orders/backend';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShipmentDetailView } from '../../../../../../components/delivery/DeliveryViews';
import { readDeliveryWorkspace } from '../../../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Shipment details' };

export default async function ShipmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const live = await readCommerceAdmin<LiveRecord>('shipments/' + encodeURIComponent(id));
  if (live.live)
    return (
      <LiveCommerceWorkspace
        area="shipments"
        records={live.value ? [live.value] : []}
        error={live.error}
        details
      />
    );
  const { delivery } = await readDeliveryWorkspace();
  if (!delivery.shipments.some(s => s.id === id)) notFound();
  return <ShipmentDetailView shipmentId={id} initialDelivery={delivery} />;
}
