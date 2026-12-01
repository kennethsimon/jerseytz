import type { Metadata } from 'next';
import { CustomReportBuilderView } from '../../../../../components/analytics/SpecialtyAndReportsWorkspaces';
import { executeCustomReport } from '../../../../../lib/analytics/reports';
import { readAdminAnalyticsDataset } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Custom Report Builder' };

export default async function CustomReportBuilderPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [rawParams, dataset] = await Promise.all([
    searchParams,
    readAdminAnalyticsDataset('reports:write'),
  ]);

  const editId = typeof rawParams.edit === 'string' ? rawParams.edit.trim() : '';
  const initialReport = editId
    ? dataset.reportsState.savedReports.find(r => r.id === editId)
    : undefined;

  const initialPreview = executeCustomReport(
    initialReport ?? {
      name: 'Regional Order Sales',
      dataSource: 'orders',
      dimension: 'region',
      metrics: ['count', 'units_sold', 'net_sales'],
      preset: '30d',
      sortBy: 'net_sales',
      sortDir: 'desc',
      chartType: 'bar',
    },
    dataset,
  );

  return (
    <CustomReportBuilderView
      reportsState={dataset.reportsState}
      initialReport={initialReport}
      initialPreview={initialPreview}
    />
  );
}
