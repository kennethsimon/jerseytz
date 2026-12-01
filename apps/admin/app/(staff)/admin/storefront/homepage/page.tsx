import type { Metadata } from 'next';
import { HomepageEditorWorkspace } from '../../../../../components/storefront/HomepageEditor';
import { readAdminStorefrontBundle } from '../../../../../lib/storefront/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Homepage Editor | JerseyTZ Admin' };

export default async function HomepageEditorPage() {
  const { storefront, catalogue, marketing, discounts, orders } = await readAdminStorefrontBundle();
  return (
    <HomepageEditorWorkspace
      initialCms={storefront}
      catalogue={catalogue}
      marketing={marketing}
      discounts={discounts}
      orders={orders}
    />
  );
}
