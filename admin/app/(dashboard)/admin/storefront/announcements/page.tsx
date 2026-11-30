import type { Metadata } from 'next';
import { AnnouncementsWorkspace } from '../../../../../components/storefront/BannersAndAnnouncements';
import { readAdminStorefrontBundle } from '../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Announcements | JerseyTZ Admin' };

export default async function AnnouncementsPage() {
  const { storefront } = await readAdminStorefrontBundle();
  return <AnnouncementsWorkspace initialCms={storefront} />;
}
