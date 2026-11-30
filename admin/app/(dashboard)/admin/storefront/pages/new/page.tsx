import type { Metadata } from 'next';
import { PageEditorWorkspace } from '../../../../../../components/storefront/PagesAndNavViews';
import { readAdminStorefrontBundle } from '../../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Create Page | JerseyTZ Admin' };

export default async function NewStorefrontPage() {
  const { storefront } = await readAdminStorefrontBundle();
  return <PageEditorWorkspace initialCms={storefront} />;
}
