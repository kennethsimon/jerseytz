import type { Metadata } from 'next';
import { RefundsListing } from '../../../../../components/payments/RefundsAndSettingsViews';
import { readPaymentsWorkspace } from '../../../../../lib/payments/server';

export const metadata: Metadata = { title: 'Refunds' };

export default async function RefundsPage() {
  const { payments, orders } = await readPaymentsWorkspace();
  return <RefundsListing initialPayments={payments} initialOrders={orders} />;
}
