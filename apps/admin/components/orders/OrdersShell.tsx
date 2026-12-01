'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { Catalogue } from '../../lib/catalogue/model';
import type { InventoryState } from '../../lib/inventory/model';
import {
  fulfillmentStatuses,
  orderSources,
  orderStatuses,
  paymentStatuses,
  personalizationStatuses,
  returnStatuses,
  type AdminFulfillmentStatus,
  type AdminOrderStatus,
  type AdminPaymentStatus,
  type OrderSource,
  type OrdersState,
  type PersonalizationStatus,
  type ReturnStatus,
} from '../../lib/orders/model';

const orderLabel = new Map<string, string>(orderStatuses);
const paymentLabel = new Map<string, string>(paymentStatuses);
const fulfillmentLabel = new Map<string, string>(fulfillmentStatuses);
const printLabel = new Map<string, string>(personalizationStatuses);
const sourceLabel = new Map<string, string>(orderSources);
const returnLabel = new Map<string, string>(returnStatuses);

export function OrdersSubnav({ draftsCount, pendingJobsCount, openReturnsCount }: {
  draftsCount?: number;
  pendingJobsCount?: number;
  openReturnsCount?: number;
}) {
  const path = usePathname();
  const items = [
    { href: '/admin/orders', label: 'Orders', exact: true },
    { href: '/admin/orders/drafts', label: 'Drafts', badge: draftsCount },
    { href: '/admin/fulfillment', label: 'Fulfillment' },
    { href: '/admin/personalization', label: 'Personalization', badge: pendingJobsCount },
    { href: '/admin/orders/returns', label: 'Returns', badge: openReturnsCount },
  ];
  return <nav className="inv-subnav no-print" aria-label="Order operations">
    {items.map(item => {
      const active = item.exact
        ? path === item.href || (/^\/admin\/orders\/[^/]+/.test(path) && !path.startsWith('/admin/orders/drafts') && !path.startsWith('/admin/orders/returns') && path !== '/admin/orders/new')
        : path === item.href || path.startsWith(item.href + '/');
      return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}>
        {item.label}
        {item.badge !== undefined && item.badge > 0 && <span className="inv-subnav-badge">{item.badge}</span>}
      </Link>;
    })}
  </nav>;
}

export function OrderStatusBadge({ status }: { status: AdminOrderStatus }) {
  const tone = status === 'completed' ? 'success' : status === 'cancelled' ? 'danger' : status === 'archived' ? 'neutral' : 'info';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{orderLabel.get(status) ?? status}</span>;
}

export function PaymentStatusBadge({ status }: { status: AdminPaymentStatus }) {
  const tone = status === 'paid' ? 'success' : status === 'failed' ? 'danger' : status === 'refunded' || status === 'partially-refunded' ? 'neutral' : 'warning';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{paymentLabel.get(status) ?? status}</span>;
}

export function FulfillmentStatusBadge({ status }: { status: AdminFulfillmentStatus }) {
  const tone = status === 'delivered' ? 'success' : status === 'returned' ? 'danger' : status === 'unfulfilled' ? 'neutral' : 'info';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{fulfillmentLabel.get(status) ?? status}</span>;
}

export function PersonalizationStatusBadge({ status }: { status: PersonalizationStatus }) {
  const tone = status === 'completed' ? 'success' : status === 'rework-required' ? 'danger' : status === 'not-required' || status === 'cancelled' ? 'neutral' : 'warning';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{printLabel.get(status) ?? status}</span>;
}

export function ReturnStatusBadge({ status }: { status: ReturnStatus }) {
  const tone = status === 'completed' || status === 'approved' ? 'success' : status === 'rejected' || status === 'cancelled' ? 'neutral' : 'warning';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{returnLabel.get(status) ?? status}</span>;
}

export function sourceText(source: OrderSource) {
  return sourceLabel.get(source) ?? source;
}

export function useOrdersMutation(
  initialOrders: OrdersState,
  initialInventory: InventoryState,
  initialCatalogue: Catalogue,
) {
  const [orders, setOrders] = useState(initialOrders);
  const [inventory, setInventory] = useState(initialInventory);
  const [catalogue] = useState(initialCatalogue);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const router = useRouter();

  async function mutate(action: string, payload: unknown, successMessage: string) {
    if (pending) return { ok: false as const, error: 'An order operation is already in progress.' };
    setPending(true);
    setNotice(undefined);
    try {
      const response = await fetch('/admin-api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: orders.revision, action, payload }),
      });
      const result = await response.json();
      if (!response.ok) {
        const message = result.error || 'Order update failed.';
        setNotice({ text: message, error: true });
        return { ok: false as const, error: message };
      }
      setOrders(result.orders);
      if (result.inventory) setInventory(result.inventory);
      setNotice({ text: successMessage });
      router.refresh();
      return { ok: true as const, orders: result.orders as OrdersState, inventory: result.inventory as InventoryState, meta: result.meta as Record<string, string> | undefined };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Order update failed.';
      setNotice({ text: message, error: true });
      return { ok: false as const, error: message };
    } finally {
      setPending(false);
    }
  }

  const feedback = notice && (
    <div className={`catalog-feedback ${notice.error ? 'catalog-alert' : ''}`} role={notice.error ? 'alert' : 'status'}>
      {notice.text}
    </div>
  );

  return { orders, inventory, catalogue, pending, feedback, mutate };
}
