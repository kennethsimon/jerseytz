import type { Metadata } from 'next';
import { FlashSalesWorkspace } from '../../../../../components/marketing/MarketingViews';
import { readAdminMarketingBundle } from '../../../../../lib/marketing/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Flash Sales | JerseyTZ Admin' };

export default async function FlashSalesPage() {
  const { marketing, catalogue, discounts, storefront } = await readAdminMarketingBundle();
  return <FlashSalesWorkspace initialMarketing={marketing} catalogue={catalogue} discounts={discounts} storefront={storefront} />;
}
