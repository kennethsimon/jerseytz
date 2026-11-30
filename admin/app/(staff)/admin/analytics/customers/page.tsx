import type { Metadata } from 'next';
import { CustomerAnalyticsView } from '../../../../../components/analytics/SpecialtyAndReportsWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Customer Analytics' };

export default async function CustomerAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report, options, hasLiveOrders } = await loadAnalyticsWorkspaceBundle(searchParams, 'customers:analytics');
  return <CustomerAnalyticsView report={report} options={options} hasLiveOrders={hasLiveOrders} />;
}
