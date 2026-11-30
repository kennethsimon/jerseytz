import type { Metadata } from 'next';
import { NavigationWorkspace } from '../../../../../components/storefront/PagesAndNavViews';
import { readAdminStorefrontBundle } from '../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Navigation | JerseyTZ Admin' };

export default async function NavigationPage() {
  const { storefront, catalogue } = await readAdminStorefrontBundle();
  return <NavigationWorkspace initialCms={storefront} catalogue={catalogue} />;
}
