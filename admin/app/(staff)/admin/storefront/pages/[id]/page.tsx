import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageEditorWorkspace } from '../../../../../../components/storefront/PagesAndNavViews';
import { readAdminStorefrontBundle } from '../../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Edit Page | JerseyTZ Admin' };

export default async function EditStorefrontPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { storefront } = await readAdminStorefrontBundle();
  if (!storefront.pages.some(p => p.id === id)) notFound();
  return <PageEditorWorkspace initialCms={storefront} pageId={id} />;
}
