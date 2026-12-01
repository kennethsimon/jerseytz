'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDownToLine, PackagePlus } from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import {
  listVariantInventory,
  summarizeInventory,
  type InventoryState,
  type VariantInventoryRow,
} from '../../lib/inventory/model';
import { exportReplenishmentCsv } from '../../lib/inventory/csv';
import { Amount, ConfirmDialog, PageHeading, Thumbnail } from '../catalogue/Controls';
import { downloadText, InventorySubnav, StockBadge, useInventoryMutation } from './InventoryShell';

export function LowStockView({ initialInventory, initialCatalogue, assets }: {
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
  assets: string[];
}) {
  const { inventory, catalogue, pending, feedback, mutate } = useInventoryMutation(initialInventory, initialCatalogue);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<{ row: VariantInventoryRow; field: 'threshold' | 'reorder' }>();
  const [editVal, setEditVal] = useState<number | null>(0);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkThreshold, setBulkThreshold] = useState<number | null>(inventory.settings.defaultLowStockThreshold);

  const summary = summarizeInventory(catalogue, inventory);
  const rows = listVariantInventory(catalogue, inventory).filter(r => r.status === 'low-stock' || r.status === 'out-of-stock');
  const affectedProducts = new Set(rows.map(r => r.product.id)).size;
  const validSelected = selected.filter(id => rows.some(r => r.variant.id === id));

  async function saveSingle() {
    if (!editing) return;
    const payload = editing.field === 'threshold'
      ? { variantIds: [editing.row.variant.id], lowStockThreshold: editVal }
      : { variantIds: [editing.row.variant.id], reorderQuantity: editVal ?? 0 };
    const res = await mutate('bulk-config', payload, `Updated ${editing.field === 'threshold' ? 'low-stock threshold' : 'reorder quantity'} for ${editing.row.variant.sku}.`);
    if (res.ok) setEditing(undefined);
  }

  async function saveBulkThreshold() {
    if (!validSelected.length) return;
    const res = await mutate('bulk-config', { variantIds: validSelected, lowStockThreshold: bulkThreshold }, `Updated thresholds for ${validSelected.length} variants.`);
    if (res.ok) { setSelected([]); setBulkOpen(false); }
  }

  return <div className="inv-stack">
    <PageHeading
      title="Low stock & replenishment"
      description="Monitor variants below their low-stock threshold or out of stock."
      actions={<>
        <button type="button" className="catalog-button" disabled={!rows.length} onClick={() => downloadText('jerseytz-replenishment.csv', exportReplenishmentCsv(rows))}>
          <ArrowDownToLine size={15} />Export replenishment list
        </button>
        <Link className="catalog-button catalog-primary" href="/admin/inventory/adjustments/new?type=receive"><PackagePlus size={15} />Receive stock</Link>
      </>}
    />
    <InventorySubnav lowStockCount={rows.length} />
    {feedback}

    <dl className="inv-summary" aria-label="Replenishment summary">
      <div className="inv-stat"><dt>Low-stock variants</dt><dd>{summary.lowStockCount}</dd><small>At or below threshold</small></div>
      <div className="inv-stat"><dt>Out-of-stock variants</dt><dd>{summary.outOfStockCount}</dd><small>Zero available (priority)</small></div>
      <div className="inv-stat"><dt>Affected products</dt><dd>{affectedProducts}</dd><small>Products needing restock</small></div>
      <div className="inv-stat"><dt>Without threshold</dt><dd>{summary.missingThresholdCount}</dd><small>Tracked variants without limit</small></div>
    </dl>

    <section className="admin-panel catalog-table-panel">
      {validSelected.length > 0 && <div className="catalog-bulk">
        <strong>{validSelected.length} selected</strong>
        <button type="button" className="catalog-button" onClick={() => setBulkOpen(true)}>Bulk update threshold</button>
        <button type="button" className="catalog-link" onClick={() => setSelected([])}>Clear selection</button>
      </div>}

      {rows.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th><input type="checkbox" aria-label="Select all low-stock variants"
              checked={rows.every(r => validSelected.includes(r.variant.id))}
              onChange={e => setSelected(e.target.checked ? rows.map(r => r.variant.id) : [])} /></th>
            <th>Product</th><th>Size</th><th>SKU</th><th>Location</th>
            <th className="inv-num">Available</th><th className="inv-num">Threshold</th>
            <th className="inv-num">Reorder qty</th><th className="inv-num">Incoming</th><th>Status</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {rows.map(row => {
              const primaryLoc = inventory.locations.find(l => l.id === row.config.primaryLocationId)?.name ?? 'Default';
              return <tr key={row.variant.id}>
                <td><input type="checkbox" aria-label={`Select ${row.variant.sku}`} checked={validSelected.includes(row.variant.id)}
                  onChange={e => setSelected(p => e.target.checked ? [...p, row.variant.id] : p.filter(id => id !== row.variant.id))} /></td>
                <th scope="row"><Link className="catalog-row-name" href={`/admin/inventory/${encodeURIComponent(row.variant.id)}`}>
                  <Thumbnail media={row.product.media[0]} assets={assets} />
                  <span><strong>{row.product.name}</strong><small>{row.product.season}</small></span>
                </Link></th>
                <td>{row.variant.size}</td>
                <td><code>{row.variant.sku}</code></td>
                <td>{primaryLoc}</td>
                <td className="inv-num"><strong>{row.available}</strong></td>
                <td className="inv-num">{row.threshold ?? '—'}</td>
                <td className="inv-num">{row.reorderQuantity}</td>
                <td className="inv-num">{row.incoming}</td>
                <td><StockBadge status={row.status} /></td>
                <td>
                  <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
                    <Link className="catalog-button" href={`/admin/inventory/adjustments/new?variant=${encodeURIComponent(row.variant.id)}&type=receive`}>Receive</Link>
                    <button type="button" className="catalog-button" onClick={() => { setEditing({ row, field: 'threshold' }); setEditVal(row.threshold); }}>Threshold</button>
                    <button type="button" className="catalog-button" onClick={() => { setEditing({ row, field: 'reorder' }); setEditVal(row.reorderQuantity); }}>Reorder</button>
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No low-stock or out-of-stock variants</strong>
        <p>All tracked variants are currently above their configured low-stock thresholds.</p>
        <Link className="catalog-button" href="/admin/inventory">View all inventory</Link>
      </div>}
    </section>

    {editing && <ConfirmDialog
      title={`Edit ${editing.field === 'threshold' ? 'low-stock threshold' : 'reorder quantity'} · ${editing.row.variant.sku}`}
      action="Save"
      cancel={() => setEditing(undefined)}
      confirm={() => void saveSingle()}
      pending={pending}
    >
      <Amount label={editing.field === 'threshold' ? 'Low-stock threshold' : 'Reorder quantity'} value={editVal} onChange={setEditVal} optional={editing.field === 'threshold'} />
    </ConfirmDialog>}

    {bulkOpen && <ConfirmDialog
      title="Bulk update low-stock threshold"
      action="Apply threshold"
      cancel={() => setBulkOpen(false)}
      confirm={() => void saveBulkThreshold()}
      pending={pending}
    >
      <p>Update threshold for <strong>{validSelected.length}</strong> selected variants.</p>
      <Amount label="Low-stock threshold" value={bulkThreshold} onChange={setBulkThreshold} optional />
    </ConfirmDialog>}
  </div>;
}
