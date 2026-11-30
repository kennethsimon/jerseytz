import type { Metadata } from 'next';
import { CampaignEditorWorkspace } from '../../../../../../components/marketing/MarketingViews';
import { readAdminMarketingBundle } from '../../../../../../lib/marketing/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Create Campaign | JerseyTZ Admin' };

export default async function NewCampaignPage() {
  const { marketing, catalogue, discounts, customers, storefront } = await readAdminMarketingBundle();
  return <CampaignEditorWorkspace initialMarketing={marketing} catalogue={catalogue} discounts={discounts} customers={customers} storefront={storefront} />;
}
