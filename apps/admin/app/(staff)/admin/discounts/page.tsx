import { workspaceAvailability } from '../../../../components/WorkspaceAvailability';
import type { Metadata } from 'next';
import { DiscountsListing } from '../../../../components/discounts/DiscountsViews';
import { readAdminDiscountsBundle } from '../../../../lib/discounts/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Discounts | JerseyTZ Admin' };

export default async function DiscountsPage() {
  const availability = await workspaceAvailability(
    '/admin/discounts', 'Discounts', 'Discount management is awaiting a connection to the live promotions service.',
  );
  if (availability) return availability;
  const { catalogue, discounts, customers } = await readAdminDiscountsBundle();
  return <DiscountsListing initialDiscounts={discounts} catalogue={catalogue} customers={customers} />;
}
