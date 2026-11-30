import type { Metadata } from 'next';
import { MarketingOverviewWorkspace } from '../../../../components/marketing/MarketingViews';
import { readAdminMarketingBundle } from '../../../../lib/marketing/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Marketing | JerseyTZ Admin' };

export default async function MarketingPage() {
  const { marketing, discounts, orders, customers } = await readAdminMarketingBundle();
  return <MarketingOverviewWorkspace initialMarketing={marketing} discounts={discounts} orders={orders} customers={customers} />;
}
