import type { Metadata } from 'next';
import { BannersWorkspace } from '../../../../../components/storefront/BannersAndAnnouncements';
import { readAdminStorefrontBundle } from '../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Banners | JerseyTZ Admin' };

export default async function BannersPage() {
  const { storefront, catalogue, marketing } = await readAdminStorefrontBundle();
  return <BannersWorkspace initialCms={storefront} catalogue={catalogue} marketing={marketing} />;
}
