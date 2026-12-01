import type { Metadata } from 'next';
import { PaymentAnalyticsView } from '../../../../../components/analytics/SpecialtyAndReportsWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Payment & Refund Analytics' };

export default async function PaymentAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report, options, hasLiveOrders } = await loadAnalyticsWorkspaceBundle(searchParams, 'finance:read');
  return <PaymentAnalyticsView report={report} options={options} hasLiveOrders={hasLiveOrders} />;
}
