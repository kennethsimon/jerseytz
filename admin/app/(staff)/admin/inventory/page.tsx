import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InventoryListing } from '../../../../components/inventory/InventoryListing';
import { readInventoryWorkspace } from '../../../../lib/inventory/server';

export const metadata: Metadata = { title: 'Inventory' };

export default async function InventoryPage() {
  const { catalogue, inventory, assets } = await readInventoryWorkspace();
  return <Suspense fallback={<section className="admin-panel admin-empty" role="status"><h1>Inventory</h1><p>Loading inventory balances…</p></section>}>
    <InventoryListing initialInventory={inventory} initialCatalogue={catalogue} assets={assets} />
  </Suspense>;
}
