import type { Metadata } from 'next';
import { DeliveryAnalyticsView } from '../../../../../components/analytics/SpecialtyAndReportsWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Delivery & Logistics Analytics' };

export default async function DeliveryAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report, options, hasLiveOrders } = await loadAnalyticsWorkspaceBundle(searchParams, 'analytics:read');
  return <DeliveryAnalyticsView report={report} options={options} hasLiveOrders={hasLiveOrders} />;
}
