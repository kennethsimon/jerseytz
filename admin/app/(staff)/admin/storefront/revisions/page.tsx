import type { Metadata } from 'next';
import { RevisionsWorkspace } from '../../../../../components/storefront/PagesAndNavViews';
import { readAdminStorefrontBundle } from '../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Revision History | JerseyTZ Admin' };

export default async function RevisionsPage() {
  const { storefront } = await readAdminStorefrontBundle();
  return <RevisionsWorkspace initialCms={storefront} />;
}
