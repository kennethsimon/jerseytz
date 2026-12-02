import { workspaceAvailability } from '../../../../components/WorkspaceAvailability';
import type { Metadata } from 'next';
import { AnalyticsOverviewView } from '../../../../components/analytics/OperationalWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Business Analytics' };

export default async function AnalyticsOverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const availability = await workspaceAvailability(
    '/admin/analytics', 'Analytics', 'Analytics is awaiting a connection to live store data.',
  );
  if (availability) return availability;
  const { report, options, hasLiveOrders } = await loadAnalyticsWorkspaceBundle(searchParams, 'analytics:read');
  return <AnalyticsOverviewView report={report} options={options} hasLiveOrders={hasLiveOrders} />;
}
