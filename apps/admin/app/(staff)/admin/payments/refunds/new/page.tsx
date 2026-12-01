import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NewRefundForm } from '../../../../../../components/payments/RefundsAndSettingsViews';
import { readPaymentsWorkspace } from '../../../../../../lib/payments/server';

export const metadata: Metadata = { title: 'Create refund' };

export default async function NewRefundPage() {
  const { payments, orders } = await readPaymentsWorkspace();
  return <Suspense fallback={<section className="admin-panel admin-empty" role="status"><h1>Create refund</h1><p>Loading…</p></section>}>
    <NewRefundForm initialPayments={payments} initialOrders={orders} />
  </Suspense>;
}
