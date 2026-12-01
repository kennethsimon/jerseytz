import type { Metadata } from 'next';
import { FinancialAnalyticsView } from '../../../../../components/analytics/OperationalWorkspaces';
import { loadAnalyticsWorkspaceBundle } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Financial Reporting' };

export default async function FinancialAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report, options, hasLiveOrders } = await loadAnalyticsWorkspaceBundle(searchParams, 'finance:read');
  return <FinancialAnalyticsView report={report} options={options} hasLiveOrders={hasLiveOrders} />;
}
