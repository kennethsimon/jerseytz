import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CampaignEditorWorkspace } from '../../../../../../components/marketing/MarketingViews';
import { readAdminMarketingBundle } from '../../../../../../lib/marketing/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Edit Campaign | JerseyTZ Admin' };

export default async function EditCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { marketing, catalogue, discounts, customers, storefront } = await readAdminMarketingBundle();
  if (!marketing.campaigns.some(c => c.id === id)) notFound();
  return <CampaignEditorWorkspace initialMarketing={marketing} catalogue={catalogue} discounts={discounts} customers={customers} storefront={storefront} campaignId={id} />;
}
