import type { Metadata } from 'next';
import { CampaignsListingWorkspace } from '../../../../../components/marketing/MarketingViews';
import { readAdminMarketingBundle } from '../../../../../lib/marketing/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Campaigns | JerseyTZ Admin' };

export default async function CampaignsPage() {
  const { marketing, discounts, orders, customers } = await readAdminMarketingBundle();
  return <CampaignsListingWorkspace initialMarketing={marketing} discounts={discounts} orders={orders} customers={customers} />;
}
