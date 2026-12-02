import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { isAdminPreviewEnabled } from '@jerseytz/config';
import { OverviewInventory } from '../../../components/catalogue/OverviewInventory';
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
    <div className="an-workspace">
      <header className="admin-page-heading">
        <div>
          <h1>Administrative overview</h1>
          <p>
            Signed in as <strong>{ctx.access.name}</strong> ({ctx.access.roleLabel}) ·{' '}
            {ctx.access.permissions.length} active permissions
          </p>
        </div>
      </header>

      <Suspense fallback={<p role="status">Loading catalogue and stock…</p>}>
        <OverviewInventory />
      </Suspense>
      <section className="stg-card">
        <div className="stg-card-head">
          <div>
            <h2>Identity & access control active</h2>
            <p>
              Staff authentication, TOTP MFA, granular RBAC, and PostgreSQL security audit logs are
              live. Commerce modules connect incrementally in Phases 12.3–12.8.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Link href="/admin/profile" className="catalog-button catalog-primary">
            My profile & sessions
          </Link>
          {ctx.permissionsSet.has('staff.read') && (
            <Link href="/admin/settings/staff" className="catalog-button">
              Staff directory
            </Link>
          )}
          {ctx.permissionsSet.has('roles.read') && (
            <Link href="/admin/settings/roles" className="catalog-button">
              Roles & permissions
            </Link>
          )}
          {ctx.permissionsSet.has('audit_logs.read') && (
            <Link href="/admin/settings/activity" className="catalog-button">
              Security audit logs
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
