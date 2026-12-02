import { workspaceAvailability } from '../../../../components/WorkspaceAvailability';
import type { Metadata } from 'next';
import { MarketingOverviewWorkspace } from '../../../../components/marketing/MarketingViews';
import { readAdminMarketingBundle } from '../../../../lib/marketing/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Marketing | JerseyTZ Admin' };

export default async function MarketingPage() {
  const availability = await workspaceAvailability(
    '/admin/marketing', 'Campaigns', 'Campaign management is awaiting a connection to the live marketing service.',
  );
  if (availability) return availability;
  const { marketing, discounts, orders, customers } = await readAdminMarketingBundle();
  return <MarketingOverviewWorkspace initialMarketing={marketing} discounts={discounts} orders={orders} customers={customers} />;
}
