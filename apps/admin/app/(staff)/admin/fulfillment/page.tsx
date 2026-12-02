import {
  LiveCommerceWorkspace,
  type LiveRecord,
} from '../../../../components/orders/LiveCommerceWorkspace';
import { readCommerceAdmin } from '../../../../lib/orders/backend';
import type { Metadata } from 'next';
import { FulfillmentQueue } from '../../../../components/orders/FulfillmentView';
import { readOrdersWorkspace } from '../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Fulfillment' };

export default async function FulfillmentPage() {
  const live = await readCommerceAdmin<LiveRecord[]>('fulfillments');
  if (live.live)
    return (
      <LiveCommerceWorkspace area="fulfillment" records={live.value ?? []} error={live.error} />
    );
  const { orders, inventory, catalogue } = await readOrdersWorkspace();
  return (
    <FulfillmentQueue
      initialOrders={orders}
      initialInventory={inventory}
      initialCatalogue={catalogue}
    />
  );
}
