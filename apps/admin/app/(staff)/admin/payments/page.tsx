import type { Metadata } from 'next';
import { PaymentsListing } from '../../../../components/payments/PaymentsViews';
import { readPaymentsWorkspace } from '../../../../lib/payments/server';

export const metadata: Metadata = { title: 'Payments' };

export default async function PaymentsPage() {
  const { payments, orders } = await readPaymentsWorkspace();
  return <PaymentsListing initialPayments={payments} initialOrders={orders} />;
}
