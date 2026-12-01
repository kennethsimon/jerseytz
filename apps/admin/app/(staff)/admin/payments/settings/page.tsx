import type { Metadata } from 'next';
import { PaymentSettingsView } from '../../../../../components/payments/RefundsAndSettingsViews';
import { readPaymentsWorkspace } from '../../../../../lib/payments/server';

export const metadata: Metadata = { title: 'Payment settings' };

export default async function PaymentSettingsPage() {
  const { payments, orders, delivery } = await readPaymentsWorkspace();
  return <PaymentSettingsView initialPayments={payments} initialOrders={orders} delivery={delivery} />;
}
