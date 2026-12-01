import type { Metadata } from 'next';
import { ReportsCentreView } from '../../../../components/analytics/SpecialtyAndReportsWorkspaces';
import { readAdminAnalyticsDataset } from '../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Reports Centre' };

export default async function ReportsCentrePage() {
  const dataset = await readAdminAnalyticsDataset('reports:read');
  return <ReportsCentreView reportsState={dataset.reportsState} />;
}
