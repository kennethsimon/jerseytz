import type { Metadata } from 'next';
import { StorefrontOverviewWorkspace } from '../../../../components/storefront/MediaAndOverview';
import { readAdminStorefrontBundle } from '../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Storefront Content | JerseyTZ Admin' };

export default async function StorefrontOverviewPage() {
  const { storefront, catalogue, marketing } = await readAdminStorefrontBundle();
  return <StorefrontOverviewWorkspace cms={storefront} catalogue={catalogue} marketing={marketing} />;
}
