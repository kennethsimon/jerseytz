import type { Metadata } from 'next';
import { DiscountWorkspace } from '../../../../../components/discounts/DiscountsViews';
import { readAdminDiscountsBundle } from '../../../../../lib/discounts/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Create Discount | JerseyTZ Admin' };

export default async function NewDiscountPage() {
  const { catalogue, discounts, customers } = await readAdminDiscountsBundle();
  return <DiscountWorkspace initialDiscounts={discounts} catalogue={catalogue} customers={customers} />;
}
