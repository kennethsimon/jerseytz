import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { VariantDetail } from '../../../../../components/inventory/VariantDetail';
import { readInventoryWorkspace } from '../../../../../lib/inventory/server';

export const metadata: Metadata = { title: 'Variant inventory' };

export default async function VariantInventoryPage({ params }: { params: Promise<{ variantId: string }> }) {
  const { variantId: raw } = await params;
  const variantId = decodeURIComponent(raw);
  const { catalogue, inventory, assets } = await readInventoryWorkspace();
  const exists = catalogue.products.some(p => p.variants.some(v => v.id === variantId));
  if (!exists) notFound();
  return <VariantDetail variantId={variantId} initialInventory={inventory} initialCatalogue={catalogue} assets={assets} />;
}
