import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OrdersListing } from '../../../../components/orders/OrdersListing';
import { readOrdersWorkspace } from '../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Orders' };

export default async function OrdersPage() {
  const { orders, inventory, catalogue } = await readOrdersWorkspace();
  return <Suspense fallback={<section className="admin-panel admin-empty" role="status"><h1>Orders</h1><p>Loading orders…</p></section>}>
    <OrdersListing initialOrders={orders} initialInventory={inventory} initialCatalogue={catalogue} />
  </Suspense>;
}
