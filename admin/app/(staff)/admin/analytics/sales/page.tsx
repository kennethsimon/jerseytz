import type { Metadata } from 'next';
import { SalesAnalyticsView } from '../../../../../components/analytics/OperationalWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sales Analytics' };

export default async function SalesAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report, options, hasLiveOrders } = await loadAnalyticsWorkspaceBundle(searchParams, 'analytics:read');
  return <SalesAnalyticsView report={report} options={options} hasLiveOrders={hasLiveOrders} />;
}
