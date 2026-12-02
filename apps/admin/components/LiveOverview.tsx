import Link from 'next/link';
import {
  ArrowRight,
  Boxes,
  ClipboardList,
  Package,
  Paintbrush,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { Suspense } from 'react';
import { readCommerceAdmin } from '../lib/orders/backend';
import { formatFullDate, formatMoney } from '../lib/format';
import type { GranularPermission } from '../lib/settings/permissions';
import { OverviewInventory } from './catalogue/OverviewInventory';
import { DataTable } from './Tables';

const workflows = [
  { href: '/admin/orders', label: 'Orders', permission: 'orders.read', icon: ClipboardList },
  { href: '/admin/inventory', label: 'Inventory', permission: 'inventory.read', icon: Boxes },
  {
    href: '/admin/personalization',
    label: 'Personalization',
    permission: 'personalization.read',
    icon: Paintbrush,
  },
  {
    href: '/admin/fulfillment',
    label: 'Fulfillment',
    permission: 'fulfillment.read',
    icon: Package,
  },
  {
    href: '/admin/delivery/shipments',
    label: 'Shipments',
    permission: 'fulfillment.read',
    icon: Truck,
  },
] as const;

type RecentOrder = {
  id: string;
  reference: string;
  createdAt: string;
  status: string;
  paymentState: string;
  totalTzs: number;
};

async function RecentOrders() {
  const result = await readCommerceAdmin<RecentOrder[]>('orders');
  const orders = result.live ? result.value?.slice(0, 6) : undefined;
  if (!orders)
    return (
      <p className="admin-overview-message" role="status">
        Recent orders are temporarily unavailable.
      </p>
    );
  if (!orders.length)
    return (
      <p className="admin-overview-message">There are no orders in your assigned locations.</p>
    );

  return (
    <DataTable label="Recent orders" columns={['Order', 'Placed', 'Status', 'Total']}>
      {orders.map(order => (
        <tr key={order.id}>
          <th scope="row">
            <Link className="catalog-link" href={`/admin/orders/${order.id}`}>
              {order.reference}
            </Link>
          </th>
          <td>
            <time dateTime={order.createdAt}>{formatFullDate(order.createdAt)}</time>
          </td>
          <td>
            <span
              className="admin-status"
              data-tone={
                order.status === 'cancelled'
                  ? 'neutral'
                  : order.paymentState === 'paid'
                    ? 'success'
                    : 'warning'
              }
            >
              <i aria-hidden="true" />
              {order.status.replaceAll('_', ' ')}
            </span>
          </td>
          <td>{formatMoney(order.totalTzs)}</td>
        </tr>
      ))}
    </DataTable>
  );
}

export function LiveOverview({
  name,
  role,
  permissions,
}: {
  name: string;
  role: string;
  permissions: ReadonlySet<GranularPermission>;
}) {
  const available = workflows.filter(workflow => permissions.has(workflow.permission));

  return (
    <div className="admin-overview admin-live-overview">
      <header className="admin-page-heading">
        <div>
          <h1>Overview</h1>
          <p>Stock, orders and workflows within your staff access.</p>
        </div>
      </header>
      {permissions.has('inventory.read') && (
        <Suspense
          fallback={
            <p className="admin-overview-message" role="status">
              Loading catalogue and stock…
            </p>
          }
        >
          <OverviewInventory />
        </Suspense>
      )}
      <div className="admin-split admin-overview-primary admin-live-operations">
        {permissions.has('orders.read') && (
          <section className="admin-panel" aria-labelledby="live-recent">
            <header className="admin-panel-heading">
              <div>
                <h2 id="live-recent">Recent orders</h2>
                <p>Latest orders in your assigned locations</p>
              </div>
              <Link href="/admin/orders" className="catalog-link admin-panel-action">
                View orders <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </header>
            <Suspense
              fallback={
                <p className="admin-overview-message" role="status">
                  Loading orders…
                </p>
              }
            >
              <RecentOrders />
            </Suspense>
          </section>
        )}
        {available.length > 0 && (
          <section className="admin-panel" aria-labelledby="live-workflows">
            <header className="admin-panel-heading">
              <div>
                <h2 id="live-workflows">Workflows</h2>
                <p>Open an operational workspace</p>
              </div>
            </header>
            <ul className="admin-workflow-links">
              {available.map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <Link href={href}>
                    <span>
                      <Icon size={17} aria-hidden="true" />
                      {label}
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <section
        className="admin-panel catalog-section admin-live-access"
        aria-labelledby="live-access"
      >
        <header>
          <h2 id="live-access">
            <ShieldCheck size={18} aria-hidden="true" /> Staff access
          </h2>
          <p>
            {name} · {role}
          </p>
        </header>
        <div className="catalog-actions">
          <Link href="/admin/profile" className="catalog-button catalog-primary">
            My profile &amp; sessions
          </Link>
          {permissions.has('staff.read') && (
            <Link href="/admin/settings/staff" className="catalog-button">
              Staff directory
            </Link>
          )}
          {permissions.has('roles.read') && (
            <Link href="/admin/settings/roles" className="catalog-button">
              Roles &amp; permissions
            </Link>
          )}
          {permissions.has('audit_logs.read') && (
            <Link href="/admin/settings/activity" className="catalog-button">
              Security audit logs
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
