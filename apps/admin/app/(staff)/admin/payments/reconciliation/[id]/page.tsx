import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReconciliationView } from '../../../../../../components/payments/PaymentsViews';
import { readPaymentsWorkspace } from '../../../../../../lib/payments/server';

export const metadata: Metadata = { title: 'Statement import' };

export default async function ReconciliationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { payments, orders } = await readPaymentsWorkspace();
  if (!payments.statementImports.some(s => s.id === id)) notFound();
  return <ReconciliationView initialPayments={payments} initialOrders={orders} focusId={id} />;
}
