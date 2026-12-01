import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Overview, OverviewLoading } from '../../../components/Overview';
import { selectRange, type Range } from '../../../lib/dashboard';
import { readPreviewOverview } from '../../../lib/dashboard-service';
import { requireAdminPreview } from '../../../lib/access';

export const metadata: Metadata = { title: 'Overview' };

async function OverviewContent({ range }: { range: Range }) {
  const data = await readPreviewOverview(range);
  return <Overview range={range} data={data} />;
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ range?: string | string[] }> }) {
  requireAdminPreview('dashboard:read');
  const range = selectRange((await searchParams).range);
  return <Suspense fallback={<OverviewLoading />}><OverviewContent range={range} /></Suspense>;
}
