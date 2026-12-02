import {
  LiveCommerceWorkspace,
  type LiveRecord,
} from '../../../../../components/orders/LiveCommerceWorkspace';
import { readCommerceAdmin } from '../../../../../lib/orders/backend';
import type { Metadata } from 'next';
import { ReturnsListing } from '../../../../../components/orders/ReturnsView';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Returns' };

export default async function ReturnsPage() {
  const live = await readCommerceAdmin<LiveRecord[]>('returns');
  if (live.live)
    return <LiveCommerceWorkspace area="returns" records={live.value ?? []} error={live.error} />;
  const { orders, inventory, catalogue } = await readOrdersWorkspace();
  return (
    <ReturnsListing
      initialOrders={orders}
      initialInventory={inventory}
      initialCatalogue={catalogue}
    />
  );
}
