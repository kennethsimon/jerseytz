import type { Metadata } from 'next';
import { SegmentsListing } from '../../../../../components/customers/SegmentsView';
import { readCustomersWorkspace } from '../../../../../lib/customers/server';

export const metadata: Metadata = { title: 'Customer segments' };

export default async function SegmentsPage() {
  const { customers, orders, catalogue } = await readCustomersWorkspace();
  return <SegmentsListing initialCustomers={customers} initialOrders={orders} catalogue={catalogue} />;
}
