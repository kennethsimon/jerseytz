import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShipmentDetailView } from '../../../../../../components/delivery/DeliveryViews';
import { readDeliveryWorkspace } from '../../../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Shipment details' };

export default async function ShipmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { delivery } = await readDeliveryWorkspace();
  if (!delivery.shipments.some(s => s.id === id)) notFound();
  return <ShipmentDetailView shipmentId={id} initialDelivery={delivery} />;
}
