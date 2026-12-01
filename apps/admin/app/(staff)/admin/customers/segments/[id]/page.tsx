import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SegmentDetailView } from '../../../../../../components/customers/SegmentsView';
import { readCustomersWorkspace } from '../../../../../../lib/customers/server';

export const metadata: Metadata = { title: 'Segment details' };

export default async function SegmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { customers, orders, catalogue } = await readCustomersWorkspace();
  if (!customers.segments.some(s => s.id === id)) notFound();
  return <SegmentDetailView segmentId={id} initialCustomers={customers} initialOrders={orders} catalogue={catalogue} />;
}
