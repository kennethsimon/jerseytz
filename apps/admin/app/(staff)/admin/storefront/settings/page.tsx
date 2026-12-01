import type { Metadata } from 'next';
import { StorefrontSettingsWorkspace } from '../../../../../components/storefront/PagesAndNavViews';
import { readAdminStorefrontBundle } from '../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Storefront Settings | JerseyTZ Admin' };

export default async function StorefrontSettingsPage() {
  const { storefront } = await readAdminStorefrontBundle();
  return <StorefrontSettingsWorkspace initialCms={storefront} />;
}
