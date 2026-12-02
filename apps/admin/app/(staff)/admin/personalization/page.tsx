import {
  LiveCommerceWorkspace,
  type LiveRecord,
} from '../../../../components/orders/LiveCommerceWorkspace';
import { readCommerceAdmin } from '../../../../lib/orders/backend';
import type { Metadata } from 'next';
import { PersonalizationQueue } from '../../../../components/orders/PersonalizationView';
import { readOrdersWorkspace } from '../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Personalization' };

export default async function PersonalizationPage() {
  const live = await readCommerceAdmin<LiveRecord[]>('personalization/jobs');
  if (live.live)
    return (
      <LiveCommerceWorkspace area="personalization" records={live.value ?? []} error={live.error} />
    );
  const { orders, inventory, catalogue, assets } = await readOrdersWorkspace();
  return (
    <PersonalizationQueue
      initialOrders={orders}
      initialInventory={inventory}
      initialCatalogue={catalogue}
      assets={assets}
    />
  );
}
