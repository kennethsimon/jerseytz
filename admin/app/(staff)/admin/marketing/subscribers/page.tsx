import type { Metadata } from 'next';
import { SubscribersWorkspace } from '../../../../../components/marketing/MarketingViews';
import { readAdminMarketingBundle } from '../../../../../lib/marketing/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Newsletter Subscribers | JerseyTZ Admin' };

export default async function SubscribersPage() {
  const { marketing, customers } = await readAdminMarketingBundle();
  return <SubscribersWorkspace initialMarketing={marketing} customers={customers} />;
}
