import type { Metadata } from 'next';
import { PersonalizationAnalyticsView } from '../../../../../components/analytics/SpecialtyAndReportsWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Personalization Analytics' };

export default async function PersonalizationAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report, options, hasLiveOrders } = await loadAnalyticsWorkspaceBundle(searchParams, 'analytics:read');
  return <PersonalizationAnalyticsView report={report} options={options} hasLiveOrders={hasLiveOrders} />;
}
