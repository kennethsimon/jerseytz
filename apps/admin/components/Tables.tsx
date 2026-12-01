import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Fulfillment, OrderSummary, Payment } from '../lib/dashboard';
import { formatFullDate, formatMoney, formatNumber } from '../lib/format';

export const paymentLabels: Record<Payment, string> = { paid: 'Paid', pending: 'Pending', review: 'In review', cancelled: 'Cancelled' };
export const fulfillmentLabels: Record<Fulfillment, string> = {
  unfulfilled: 'Unfulfilled', processing: 'Processing', personalizing: 'Personalizing',
  ready: 'Ready to dispatch', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled',
};

function Status({ label, tone }: { label: string; tone: 'success' | 'warning' | 'neutral' | 'info' }) {
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{label}</span>;
}

export function DataTable({ label, columns, children }: { label: string; columns: readonly string[]; children: ReactNode }) {
  return <div className="admin-table-scroll" tabIndex={0} role="region" aria-label={`${label}, scrollable table`}>
    <table className="admin-table">
      <caption className="admin-sr-only">{label}</caption>
      <thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

export function OrdersTable({ orders }: { orders: readonly OrderSummary[] }) {
  return <DataTable label="Recent orders" columns={['Order', 'Customer', 'Date', 'Items', 'Payment', 'Fulfillment', 'Total']}>
    {orders.map(order => <tr key={order.reference}>
      <th scope="row">{order.detailHref ? <Link href={order.detailHref}>#{order.reference}</Link> : <>#{order.reference}</>}</th>
      <td>{order.customer}</td>
      <td><time dateTime={order.date}>{formatFullDate(order.date)}</time></td>
      <td>{formatNumber(order.items)}</td>
      <td><Status label={paymentLabels[order.payment]} tone={order.payment === 'paid' ? 'success' : order.payment === 'cancelled' ? 'neutral' : 'warning'} /></td>
      <td><Status label={fulfillmentLabels[order.fulfillment]}
        tone={order.fulfillment === 'delivered' ? 'success' : order.fulfillment === 'shipped' || order.fulfillment === 'processing' || order.fulfillment === 'ready' ? 'info' : 'neutral'} /></td>
      <td>{formatMoney(order.total)}</td>
    </tr>)}
  </DataTable>;
}
