import {
  LiveCommerceWorkspace,
  type LiveRecord,
} from '../../../../../components/orders/LiveCommerceWorkspace';
import { readCommerceAdmin } from '../../../../../lib/orders/backend';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FulfillmentDetailView } from '../../../../../components/orders/FulfillmentView';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Fulfillment detail' };

export default async function FulfillmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const live = await readCommerceAdmin<LiveRecord>('fulfillments/' + encodeURIComponent(id));
  if (live.live)
    return (
      <LiveCommerceWorkspace
        area="fulfillment"
        records={live.value ? [live.value] : []}
        error={live.error}
        details
      />
    );
  const { orders, inventory, catalogue, assets } = await readOrdersWorkspace();
  if (!orders.orders.some(o => o.id === id)) notFound();
  return (
    <FulfillmentDetailView
      orderId={id}
      initialOrders={orders}
      initialInventory={inventory}
      initialCatalogue={catalogue}
      assets={assets}
    />
  );
}
