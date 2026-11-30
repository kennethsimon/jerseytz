import type { Metadata } from 'next';
import { MediaLibraryWorkspace } from '../../../../../components/storefront/MediaAndOverview';
import { readAdminStorefrontBundle } from '../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Media Library | JerseyTZ Admin' };

export default async function MediaLibraryPage() {
  const { storefront, catalogue } = await readAdminStorefrontBundle();
  return <MediaLibraryWorkspace initialCms={storefront} catalogue={catalogue} />;
}
