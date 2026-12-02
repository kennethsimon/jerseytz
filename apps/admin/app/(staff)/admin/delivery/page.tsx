import { workspaceAvailability } from '../../../../components/WorkspaceAvailability';
import type { Metadata } from 'next';
import { DeliveryShipmentsView } from '../../../../components/delivery/DeliveryViews';
import { readDeliveryWorkspace } from '../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Delivery' };

export default async function DeliveryOverviewPage() {
  const availability = await workspaceAvailability(
    '/admin/delivery', 'Delivery', 'Use Shipments to pick, pack, and track orders. Staff with settings access can manage delivery rates.', [
    { href: '/admin/delivery/shipments', label: 'Shipments' },
    { href: '/admin/delivery/rates', label: 'Delivery rates', settingsAccess: true },
  ],
  );
  if (availability) return availability;
  const { delivery, orders } = await readDeliveryWorkspace();
  return <DeliveryShipmentsView initialDelivery={delivery} initialOrders={orders} heading="Delivery" />;
}
