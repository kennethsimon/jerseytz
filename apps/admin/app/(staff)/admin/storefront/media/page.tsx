import { LiveMediaLibrary } from '../../../../../components/catalogue/LiveMediaLibrary';
import { readBackendStaffAuthStage } from '../../../../../lib/settings/server';
import type { Metadata } from 'next';
import { MediaLibraryWorkspace } from '../../../../../components/storefront/MediaAndOverview';
import { readAdminStorefrontBundle } from '../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Media Library | JerseyTZ Admin' };

export default async function MediaLibraryPage() {
  const auth = await readBackendStaffAuthStage();
  if (auth.stage === 'full')
    return (
      <LiveMediaLibrary
        canUpload={auth.staff.permissions.includes('media.upload')}
        canDelete={auth.staff.permissions.includes('media.delete')}
      />
    );
  const { storefront, catalogue } = await readAdminStorefrontBundle();
  return <MediaLibraryWorkspace initialCms={storefront} catalogue={catalogue} />;
}
