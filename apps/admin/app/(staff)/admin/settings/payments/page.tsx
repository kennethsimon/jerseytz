import type { Metadata } from 'next';
import { PaymentSettingsView } from '../../../../../components/payments/RefundsAndSettingsViews';
import { SettingsWorkspaceShell } from '../../../../../components/settings/SettingsShell';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Payment Settings' };

export default async function SettingsPaymentsPage() {
  const { payments, orders, delivery } = await readFullSettingsBundle();
  return (
    <SettingsWorkspaceShell
      title="Payment settings"
      description="Shared mobile money, card, bank transfer and Cash on Delivery configuration."
    >
      <PaymentSettingsView initialPayments={payments} initialOrders={orders} delivery={delivery} />
    </SettingsWorkspaceShell>
  );
}
