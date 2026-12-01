import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DiscountWorkspace } from '../../../../../components/discounts/DiscountsViews';
import { readAdminDiscountsBundle } from '../../../../../lib/discounts/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Discount Details | JerseyTZ Admin' };

export default async function DiscountDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { catalogue, discounts, customers } = await readAdminDiscountsBundle();
  if (!discounts.discounts.some(d => d.id === id)) notFound();
  return <DiscountWorkspace initialDiscounts={discounts} catalogue={catalogue} customers={customers} discountId={id} />;
}
