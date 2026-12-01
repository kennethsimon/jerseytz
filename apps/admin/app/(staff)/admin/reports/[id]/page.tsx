import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReportDetailView } from '../../../../../components/analytics/SpecialtyAndReportsWorkspaces';
import { requireAdminPreview } from '../../../../../lib/access';
import { parseAnalyticsFilters } from '../../../../../lib/analytics/metrics';
import { buildFilterOptions } from '../../../../../lib/analytics/options';
import { executeCustomReport, generatePredefinedReport, PREDEFINED_REPORTS } from '../../../../../lib/analytics/reports';
import { readAdminAnalyticsDataset } from '../../../../../lib/analytics/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Report Detail' };

export default async function ReportDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, rawParams, dataset] = await Promise.all([
    params,
    searchParams,
    readAdminAnalyticsDataset('reports:read'),
  ]);

  const filters = parseAnalyticsFilters(rawParams);
  const options = buildFilterOptions(dataset);
  const hasLiveOrders = dataset.orders.orders.length > 0;

  const preDef = PREDEFINED_REPORTS.find(r => r.id === id);
  if (preDef) {
    if (preDef.sensitive) {
      if (preDef.category === 'customers') requireAdminPreview('customers:analytics');
      else requireAdminPreview('finance:read');
    }
    const generated = generatePredefinedReport(preDef.id, dataset, filters);
    return <ReportDetailView generated={generated} filters={filters} options={options} hasLiveOrders={hasLiveOrders} />;
  }

  const saved = dataset.reportsState.savedReports.find(r => r.id === id);
  if (!saved) notFound();

  if (saved.dataSource === 'customers') requireAdminPreview('customers:analytics');
  if (saved.dataSource === 'payments' || saved.dataSource === 'refunds' || saved.dataSource === 'inventory') {
    requireAdminPreview('finance:read');
  }

  const generated = executeCustomReport(saved, dataset, new Date().toISOString(), filters);
  generated.id = saved.id;
  return <ReportDetailView generated={generated} filters={filters} options={options} hasLiveOrders={hasLiveOrders} />;
}
