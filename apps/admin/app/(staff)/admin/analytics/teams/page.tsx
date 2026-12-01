import type { Metadata } from 'next';
import { FootballAnalyticsView } from '../../../../../components/analytics/OperationalWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Clubs, National Teams & Leagues Analytics' };

export default async function FootballAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report, options, hasLiveOrders } = await loadAnalyticsWorkspaceBundle(searchParams, 'analytics:read');
  return <FootballAnalyticsView report={report} options={options} hasLiveOrders={hasLiveOrders} />;
}
