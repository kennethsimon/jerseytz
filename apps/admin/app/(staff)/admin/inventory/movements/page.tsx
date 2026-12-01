import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MovementsView } from '../../../../../components/inventory/MovementsView';
import { readInventoryWorkspace } from '../../../../../lib/inventory/server';

export const metadata: Metadata = { title: 'Stock movements' };

export default async function MovementsPage() {
  const { catalogue, inventory } = await readInventoryWorkspace();
  return <Suspense fallback={<section className="admin-panel admin-empty" role="status"><h1>Stock movements</h1><p>Loading movement history…</p></section>}>
    <MovementsView initialInventory={inventory} initialCatalogue={catalogue} />
  </Suspense>;
}
