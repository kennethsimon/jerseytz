import type { Metadata } from 'next';
import { GeographyAnalyticsView } from '../../../../../components/analytics/SpecialtyAndReportsWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Geographic Analytics' };

export default async function GeographyAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report, options, hasLiveOrders } = await loadAnalyticsWorkspaceBundle(searchParams, 'analytics:read');
  return <GeographyAnalyticsView report={report} options={options} hasLiveOrders={hasLiveOrders} />;
}
