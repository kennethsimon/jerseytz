import type { Metadata } from 'next';
import { MarketingAnalyticsView } from '../../../../../components/analytics/SpecialtyAndReportsWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Marketing & Discount Analytics' };

export default async function MarketingAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report, options, hasLiveOrders } = await loadAnalyticsWorkspaceBundle(searchParams, 'analytics:read');
  return <MarketingAnalyticsView report={report} options={options} hasLiveOrders={hasLiveOrders} />;
}
