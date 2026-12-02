import { LiveDraftOrders } from '../../../../../components/orders/LiveDraftOrders';
import { readCommerceAdmin } from '../../../../../lib/orders/backend';
import type { ComponentProps } from 'react';
import type { Metadata } from 'next';
import { OrderForm } from '../../../../../components/orders/OrderForm';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Create order' };

export default async function NewOrderPage() {
  const live =
    await readCommerceAdmin<ComponentProps<typeof LiveDraftOrders>>('orders/drafts/options');
  if (live.live)
    return live.value ? (
      <LiveDraftOrders {...live.value} />
    ) : (
      <p role="alert">{live.error || 'Draft options unavailable.'}</p>
    );
  const { orders, inventory, catalogue, assets } = await readOrdersWorkspace();
  return (
    <OrderForm
      initialOrders={orders}
      initialInventory={inventory}
      initialCatalogue={catalogue}
      assets={assets}
    />
  );
}
