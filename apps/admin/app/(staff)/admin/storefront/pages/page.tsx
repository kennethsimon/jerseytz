import type { Metadata } from 'next';
import { PagesAndSupportWorkspace } from '../../../../../components/storefront/PagesAndNavViews';
import { readAdminStorefrontBundle } from '../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Pages & FAQs | JerseyTZ Admin' };

export default async function StorefrontPagesPage() {
  const { storefront, catalogue } = await readAdminStorefrontBundle();
  return <PagesAndSupportWorkspace initialCms={storefront} catalogue={catalogue} />;
}
