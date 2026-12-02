import type { Metadata } from 'next';
import { Suspense } from 'react';
import { isAdminPreviewEnabled } from '@jerseytz/config';
import { LiveOverview } from '../../../components/LiveOverview';
import { Overview, OverviewLoading } from '../../../components/Overview';
import { selectRange, type Range } from '../../../lib/dashboard';
import { readPreviewOverview } from '../../../lib/dashboard-service';
import { resolveActiveStaffContext } from '../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Overview' };

async function OverviewContent({ range }: { range: Range }) {
  const data = await readPreviewOverview(range);
  return <Overview range={range} data={data} />;
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>;
}) {
  const ctx = await resolveActiveStaffContext();

  if (ctx.access.mode === 'preview' && isAdminPreviewEnabled()) {
    const range = selectRange((await searchParams).range);
    return (
      <Suspense fallback={<OverviewLoading />}>
        <OverviewContent range={range} />
      </Suspense>
    );
  }

  return (
    <LiveOverview
      name={ctx.access.name}
      role={ctx.access.roleLabel}
      permissions={ctx.permissionsSet}
    />
  );
}
