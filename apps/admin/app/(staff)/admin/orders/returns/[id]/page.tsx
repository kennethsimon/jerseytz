import {
  LiveCommerceWorkspace,
  type LiveRecord,
} from '../../../../../../components/orders/LiveCommerceWorkspace';
import { readCommerceAdmin } from '../../../../../../lib/orders/backend';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReturnDetailView } from '../../../../../../components/orders/ReturnsView';
import { readOrdersWorkspace } from '../../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Return details' };

export default async function ReturnDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const live = await readCommerceAdmin<LiveRecord>('returns/' + encodeURIComponent(id));
  if (live.live)
    return (
      <LiveCommerceWorkspace
        area="returns"
        records={live.value ? [live.value] : []}
        error={live.error}
        details
      />
    );
  const { orders, inventory, catalogue } = await readOrdersWorkspace();
  if (!orders.returns.some(r => r.id === id)) notFound();
  return (
    <ReturnDetailView
      returnId={id}
      initialOrders={orders}
      initialInventory={inventory}
      initialCatalogue={catalogue}
    />
  );
}
