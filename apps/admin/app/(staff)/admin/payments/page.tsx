import { workspaceAvailability } from '../../../../components/WorkspaceAvailability';
import type { Metadata } from 'next';
import { PaymentsListing } from '../../../../components/payments/PaymentsViews';
import { readPaymentsWorkspace } from '../../../../lib/payments/server';

export const metadata: Metadata = { title: 'Payments' };

export default async function PaymentsPage() {
  const availability = await workspaceAvailability(
    '/admin/payments', 'Payments', 'Payment and refund management will be available once the payment gateway is connected.',
  );
  if (availability) return availability;
  const { payments, orders } = await readPaymentsWorkspace();
  return <PaymentsListing initialPayments={payments} initialOrders={orders} />;
}
