import type { Metadata } from 'next';
import { StorefrontAnalyticsView } from '../../../../../components/analytics/SpecialtyAndReportsWorkspaces';
import { loadAnalyticsWorkspaceBundle, readPostHogServerStatus } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Storefront & Behavioural Analytics' };

export default async function StorefrontAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report } = await loadAnalyticsWorkspaceBundle(searchParams, 'analytics:read');
  const posthogStatus = readPostHogServerStatus();
  return <StorefrontAnalyticsView report={report} posthogStatus={posthogStatus} />;
}
