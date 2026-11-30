import type { Metadata } from 'next';
import { SeoSettingsWorkspace } from '../../../../../components/storefront/PagesAndNavViews';
import { readAdminStorefrontBundle } from '../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'SEO & Metadata | JerseyTZ Admin' };

export default async function SeoSettingsPage() {
  const { storefront, catalogue } = await readAdminStorefrontBundle();
  return <SeoSettingsWorkspace initialCms={storefront} catalogue={catalogue} />;
}
