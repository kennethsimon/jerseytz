import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PaymentDetailView } from '../../../../../components/payments/PaymentsViews';
import { readPaymentsWorkspace } from '../../../../../lib/payments/server';

export const metadata: Metadata = { title: 'Payment details' };

export default async function PaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { payments, orders } = await readPaymentsWorkspace();
  if (!payments.transactions.some(t => t.id === id)) notFound();
  return <PaymentDetailView txId={id} initialPayments={payments} initialOrders={orders} />;
}
