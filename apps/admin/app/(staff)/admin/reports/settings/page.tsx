import type { Metadata } from 'next';
import { ReportsSettingsView } from '../../../../../components/analytics/SpecialtyAndReportsWorkspaces';
import { computeDataQualityReport } from '../../../../../lib/analytics/engine';
import { readAdminAnalyticsDataset } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Reporting Settings & Metric Registry' };

export default async function ReportsSettingsPage() {
  const dataset = await readAdminAnalyticsDataset('reports:read');
  const dataQuality = computeDataQualityReport(dataset);
  return <ReportsSettingsView reportsState={dataset.reportsState} dataQuality={dataQuality} />;
}
