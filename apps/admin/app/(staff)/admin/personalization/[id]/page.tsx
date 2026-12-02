import {
  LiveCommerceWorkspace,
  type LiveRecord,
} from '../../../../../components/orders/LiveCommerceWorkspace';
import { readCommerceAdmin } from '../../../../../lib/orders/backend';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PersonalizationDetailView } from '../../../../../components/orders/PersonalizationView';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Personalization job' };

export default async function PersonalizationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const live = await readCommerceAdmin<LiveRecord>(
    'personalization/jobs/' + encodeURIComponent(id),
  );
  if (live.live)
    return (
      <LiveCommerceWorkspace
        area="personalization"
        records={live.value ? [live.value] : []}
        error={live.error}
        details
      />
    );
  const { orders, inventory, catalogue } = await readOrdersWorkspace();
  if (!orders.jobs.some(j => j.id === id)) notFound();
  return (
    <PersonalizationDetailView
      jobId={id}
      initialOrders={orders}
      initialInventory={inventory}
      initialCatalogue={catalogue}
    />
  );
}
