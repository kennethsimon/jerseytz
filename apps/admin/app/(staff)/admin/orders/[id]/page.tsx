import {
  LiveOrderDetail,
  type LiveOrderDetailRecord,
} from '../../../../../components/orders/LiveOrderDetail';
import { PageHeading } from '../../../../../components/catalogue/Controls';
import { readCommerceAdmin } from '../../../../../lib/orders/backend';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { OrderDetailView } from '../../../../../components/orders/OrderDetailView';
import { readOrdersWorkspace } from '../../../../../lib/orders/server';

export const metadata: Metadata = { title: 'Order details' };

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const live = await readCommerceAdmin<LiveOrderDetailRecord>('orders/' + encodeURIComponent(id));
  if (live.live) {
    if (live.error) return (
      <div className="inv-stack">
        <PageHeading title="Order details" back={{ href: '/admin/orders', label: 'Orders' }} />
        <p className="catalog-feedback catalog-alert" role="alert">{live.error}</p>
      </div>
    );
    if (!live.value) notFound();
    const permissions = new Set(live.permissions);
    return (
      <LiveOrderDetail
        key={id}
        order={live.value}
        asOf={Date.now()}
        canCancel={permissions.has('orders.cancel')}
        canCreateFulfillment={permissions.has('fulfillment.prepare')}
        canViewFulfillment={permissions.has('fulfillment.read')}
        canViewPrinting={permissions.has('personalization.read')}
      />
    );
  }
  const { orders, inventory, catalogue, assets, storefront } = await readOrdersWorkspace();
  if (!orders.orders.some(o => o.id === id)) notFound();
  return (
    <OrderDetailView
      orderId={id}
      initialOrders={orders}
      initialInventory={inventory}
      initialCatalogue={catalogue}
      assets={assets}
      storefront={storefront}
    />
  );
}
