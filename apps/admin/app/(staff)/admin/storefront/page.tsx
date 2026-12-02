import { workspaceAvailability } from '../../../../components/WorkspaceAvailability';
import type { Metadata } from 'next';
import { StorefrontOverviewWorkspace } from '../../../../components/storefront/MediaAndOverview';
import { readAdminStorefrontBundle } from '../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Storefront Content | JerseyTZ Admin' };

export default async function StorefrontOverviewPage() {
  const availability = await workspaceAvailability(
    '/admin/storefront', 'Storefront Content', 'Storefront content editing is awaiting a connection to the live publishing service.', [{ href: '/admin/storefront/media', label: 'Media library' }],
  );
  if (availability) return availability;
  const { storefront, catalogue, marketing } = await readAdminStorefrontBundle();
  return <StorefrontOverviewWorkspace cms={storefront} catalogue={catalogue} marketing={marketing} />;
}
