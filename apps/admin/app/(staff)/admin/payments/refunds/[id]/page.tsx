import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RefundDetailView } from '../../../../../../components/payments/RefundsAndSettingsViews';
import { readPaymentsWorkspace } from '../../../../../../lib/payments/server';

export const metadata: Metadata = { title: 'Refund details' };

export default async function RefundDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { payments, orders } = await readPaymentsWorkspace();
  if (!payments.refunds.some(r => r.id === id)) notFound();
  return <RefundDetailView refundId={id} initialPayments={payments} initialOrders={orders} />;
}
