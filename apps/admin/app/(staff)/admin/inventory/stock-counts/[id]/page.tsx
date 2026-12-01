import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { StockCountDetail } from '../../../../../../components/inventory/StockCountsView';
import { readInventoryWorkspace } from '../../../../../../lib/inventory/server';

export const metadata: Metadata = { title: 'Stock count' };

export default async function StockCountDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { catalogue, inventory, assets } = await readInventoryWorkspace();
  if (!inventory.counts.some(c => c.id === id)) notFound();
  return <StockCountDetail countId={id} initialInventory={inventory} initialCatalogue={catalogue} assets={assets} />;
}
