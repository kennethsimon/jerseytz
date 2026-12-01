import type { Metadata } from 'next';
import { ProductAnalyticsView } from '../../../../../components/analytics/OperationalWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Product Analytics' };

export default async function ProductAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report, options, hasLiveOrders } = await loadAnalyticsWorkspaceBundle(searchParams, 'analytics:read');
  return <ProductAnalyticsView report={report} options={options} hasLiveOrders={hasLiveOrders} />;
}
