import type { Metadata } from 'next';
import { InventoryAnalyticsView } from '../../../../../components/analytics/OperationalWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Inventory Analytics' };

export default async function InventoryAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report, options, hasLiveOrders, slowMovingDays } = await loadAnalyticsWorkspaceBundle(searchParams, 'analytics:read');
  return (
    <InventoryAnalyticsView
      report={report}
      options={options}
      hasLiveOrders={hasLiveOrders}
      slowMovingDays={slowMovingDays}
    />
  );
}
