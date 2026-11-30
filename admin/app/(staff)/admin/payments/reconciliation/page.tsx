import type { Metadata } from 'next';
import { ReconciliationView } from '../../../../../components/payments/PaymentsViews';
import { readPaymentsWorkspace } from '../../../../../lib/payments/server';

export const metadata: Metadata = { title: 'Payment reconciliation' };

export default async function ReconciliationPage() {
  const { payments, orders } = await readPaymentsWorkspace();
  return <ReconciliationView initialPayments={payments} initialOrders={orders} />;
}
