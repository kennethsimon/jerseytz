import { LiveDraftOrders } from '../../../../../components/orders/LiveDraftOrders';
import { readCommerceAdmin } from '../../../../../lib/orders/backend';
import type { ComponentProps } from 'react';
import type { Metadata } from 'next';
import { DraftOrdersListing } from '../../../../../components/orders/OrdersListing';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Draft orders' };

export default async function DraftOrdersPage() {
  const live =
    await readCommerceAdmin<NonNullable<ComponentProps<typeof LiveDraftOrders>['drafts']>>(
      'orders/drafts',
    );
  if (live.live)
    return live.value ? (
      <LiveDraftOrders drafts={live.value} variants={[]} rates={[]} pickups={[]} />
    ) : (
      <p role="alert">{live.error || 'Draft orders unavailable.'}</p>
    );
  const { orders, inventory, catalogue } = await readOrdersWorkspace();
  return (
    <DraftOrdersListing
      initialOrders={orders}
      initialInventory={inventory}
      initialCatalogue={catalogue}
    />
  );
}
