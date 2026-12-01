import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NewAdjustmentForm } from '../../../../../../components/inventory/AdjustmentsView';
import { readInventoryWorkspace } from '../../../../../../lib/inventory/server';

export const metadata: Metadata = { title: 'Adjust stock' };

export default async function NewAdjustmentPage() {
  const { catalogue, inventory, assets } = await readInventoryWorkspace();
  return <Suspense fallback={<section className="admin-panel admin-empty" role="status"><h1>Adjust stock</h1><p>Loading adjustment workspace…</p></section>}>
    <NewAdjustmentForm initialInventory={inventory} initialCatalogue={catalogue} assets={assets} />
  </Suspense>;
}
