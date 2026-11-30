'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import {
  adjustmentReasons,
  adjustmentTypes,
  availableUnits,
  balanceAt,
  listVariantInventory,
  movementTypes,
  summarizeInventory,
  type AdjustmentReason,
  type AdjustmentType,
  type InventoryState,
} from '../../lib/inventory/model';
import { ConfirmDialog, Field, PageHeading, Section, Thumbnail } from '../catalogue/Controls';
import { DeltaMark, InventorySubnav, useInventoryMutation } from './InventoryShell';

const movementLabel = new Map<string, string>(movementTypes);
const formatDateTime = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' });

export function AdjustmentsListing({ initialInventory, initialCatalogue }: {
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
}) {
  const summary = summarizeInventory(initialCatalogue, initialInventory);
  const adjustments = initialInventory.movements.filter(m =>
    ['received', 'removed', 'correction', 'damaged', 'restored'].includes(m.type),
  );

  return <div className="inv-stack">
    <PageHeading
      title="Stock adjustments"
      description="Receive stock, record damaged units, and correct physical inventory balances."
      actions={<>
        <Link className="catalog-button" href="/admin/inventory/adjustments/new?type=receive">Receive stock</Link>
        <Link className="catalog-button catalog-primary" href="/admin/inventory/adjustments/new"><Plus size={16} />New adjustment</Link>
      </>}
    />
    <InventorySubnav lowStockCount={summary.lowStockCount + summary.outOfStockCount} />
    <section className="admin-panel catalog-table-panel">
      {adjustments.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Reference</th><th>Date</th><th>Product</th><th>Size</th><th>SKU</th><th>Type</th>
            <th className="inv-num">Change</th><th className="inv-num">New available</th><th>Location</th><th>Reason</th>
          </tr></thead>
          <tbody>
            {adjustments.slice(0, 50).map(m => <tr key={m.id}>
              <td><code>{m.reference}</code></td>
              <td><time dateTime={m.date}>{formatDateTime.format(new Date(m.date))}</time></td>
              <th scope="row"><Link href={`/admin/inventory/${encodeURIComponent(m.variantId)}`}>{m.productName}</Link></th>
              <td>{m.size}</td>
              <td><code>{m.sku}</code></td>
              <td>{movementLabel.get(m.type) ?? m.type}</td>
              <td className="inv-num"><DeltaMark value={m.delta} /></td>
              <td className="inv-num">{m.newAvailable}</td>
              <td>{m.locationName}</td>
              <td>{m.reason}</td>
            </tr>)}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No stock adjustments recorded yet</strong>
        <p>Start by receiving stock or setting initial physical quantities for your jersey variants.</p>
        <Link className="catalog-button catalog-primary" href="/admin/inventory/adjustments/new?type=receive">Receive stock</Link>
      </div>}
    </section>
  </div>;
}

export function NewAdjustmentForm({ initialInventory, initialCatalogue, assets }: {
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
  assets: string[];
}) {
  const params = useSearchParams();
  const router = useRouter();
  const { inventory, catalogue, pending, feedback, mutate } = useInventoryMutation(initialInventory, initialCatalogue);
  const summary = summarizeInventory(catalogue, inventory);
  const activeLocations = inventory.locations.filter(l => l.active);

  const initialType = (params.get('type') as AdjustmentType) || 'receive';
  const validType: AdjustmentType = adjustmentTypes.some(([k]) => k === initialType) ? initialType : 'receive';
  const preselectedVariant = params.get('variant');

  const [locationId, setLocationId] = useState(inventory.settings.defaultLocationId || activeLocations[0]?.id || '');
  const [type, setType] = useState<AdjustmentType>(validType);
  const [reason, setReason] = useState<AdjustmentReason>(validType === 'receive' ? 'new-stock' : validType === 'damage' ? 'damaged' : 'correction');
  const [externalRef, setExternalRef] = useState('');
  const [notes, setNotes] = useState('');
  const [pickerQuery, setPickerQuery] = useState('');
  const [lines, setLines] = useState<{ variantId: string; quantity: number }[]>(
    preselectedVariant ? [{ variantId: preselectedVariant, quantity: validType === 'set' ? 0 : 1 }] : [],
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [localError, setLocalError] = useState('');

  const allVariants = listVariantInventory(catalogue, inventory, locationId);
  const availableToPick = allVariants.filter(row => {
    if (lines.some(l => l.variantId === row.variant.id)) return false;
    if (!pickerQuery.trim()) return true;
    const text = `${row.product.name} ${row.variant.size} ${row.variant.sku}`.toLowerCase();
    return text.includes(pickerQuery.trim().toLowerCase());
  });

  function previewResult(variantId: string, qty: number) {
    const prev = balanceAt(inventory, variantId, locationId);
    const prevAvail = availableUnits(prev);
    let nextOnHand = prev.onHand;
    let nextAvail = prevAvail;
    if (type === 'receive') { nextOnHand = prev.onHand + qty; nextAvail = prevAvail + qty; }
    else if (type === 'remove') { nextOnHand = prev.onHand - qty; nextAvail = prevAvail - qty; }
    else if (type === 'set' || type === 'correct') { nextOnHand = qty; nextAvail = qty - prev.reserved - prev.unavailable; }
    else if (type === 'damage') { nextAvail = prevAvail - qty; }
    else if (type === 'restore') { nextAvail = prevAvail + qty; }
    return { prevOnHand: prev.onHand, prevAvail, nextOnHand, nextAvail, delta: nextAvail - prevAvail };
  }

  function validateBeforeConfirm() {
    setLocalError('');
    if (!locationId) { setLocalError('Select an active inventory location.'); return; }
    if (!lines.length) { setLocalError('Select at least one variant to adjust.'); return; }
    for (const line of lines) {
      if (!Number.isSafeInteger(line.quantity) || line.quantity < 0 || (type !== 'set' && line.quantity <= 0)) {
        setLocalError('Every selected variant must have a valid positive quantity (or 0 when setting physical stock).');
        return;
      }
      const res = previewResult(line.variantId, line.quantity);
      if (res.nextOnHand < 0 || res.nextAvail < 0) {
        const v = allVariants.find(r => r.variant.id === line.variantId);
        setLocalError(`Adjustment for ${v?.variant.sku ?? line.variantId} would result in a negative balance.`);
        return;
      }
    }
    setConfirmOpen(true);
  }

  async function submitAdjustment() {
    const res = await mutate('adjust', {
      idempotencyKey: crypto.randomUUID(),
      locationId,
      type,
      reason,
      externalRef,
      notes,
      lines,
    }, `Applied stock adjustment to ${lines.length} variant${lines.length === 1 ? '' : 's'}.`);
    setConfirmOpen(false);
    if (res.ok) router.push('/admin/inventory');
  }

  const locName = inventory.locations.find(l => l.id === locationId)?.name ?? 'Selected location';

  return <div className="inv-stack">
    <PageHeading
      title={type === 'receive' ? 'Receive stock' : 'Adjust stock'}
      description="Update physical or sellable quantities and record immutable stock movements."
      back={{ href: '/admin/inventory/adjustments', label: 'Adjustments' }}
      actions={<>
        <Link className="catalog-button" href="/admin/inventory">Cancel</Link>
        <button type="button" className="catalog-button catalog-primary" disabled={pending || !lines.length} onClick={validateBeforeConfirm}>
          Review &amp; confirm
        </button>
      </>}
    />
    <InventorySubnav lowStockCount={summary.lowStockCount + summary.outOfStockCount} />
    {feedback}
    {localError && <p className="catalog-feedback catalog-alert" role="alert">{localError}</p>}

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title="Select variants" description="Pick one or more jersey variants to adjust in a single operation.">
          <Field label="Search variants">
            <input type="search" value={pickerQuery} placeholder="Search by product name, size, or SKU" onChange={e => setPickerQuery(e.target.value)} />
          </Field>
          {availableToPick.length > 0 && <div className="catalog-picker" role="group" aria-label="Available variants">
            {availableToPick.slice(0, 20).map(row => <div className="catalog-picker-row" key={row.variant.id}>
              <Thumbnail media={row.product.media[0]} assets={assets} />
              <span><strong>{row.product.name} · {row.variant.size}</strong><small>{row.variant.sku} · Available: {row.tracked && row.verified ? row.available : 'Unverified'}</small></span>
              <button type="button" className="catalog-button" onClick={() => setLines(prev => [...prev, { variantId: row.variant.id, quantity: type === 'set' ? row.onHand : 1 }])}>
                <Plus size={14} />Select
              </button>
            </div>)}
          </div>}

          {lines.length > 0 && <>
            <h3>Selected variants ({lines.length})</h3>
            <div className="admin-table-scroll">
              <table className="admin-table catalog-table" style={{ minWidth: 560 }}>
                <thead><tr>
                  <th>Variant</th><th className="inv-num">Current avail.</th><th>Quantity</th><th className="inv-num">Resulting avail.</th><th />
                </tr></thead>
                <tbody>
                  {lines.map(line => {
                    const row = allVariants.find(r => r.variant.id === line.variantId);
                    if (!row) return null;
                    const prev = previewResult(line.variantId, line.quantity);
                    return <tr key={line.variantId}>
                      <th scope="row"><strong>{row.product.name} · {row.variant.size}</strong><br /><small className="catalog-muted">{row.variant.sku}</small></th>
                      <td className="inv-num">{prev.prevAvail}</td>
                      <td><input type="number" className="inv-count-input" min={type === 'set' ? 0 : 1} step={1} value={Number.isNaN(line.quantity) ? '' : line.quantity}
                        aria-label={`Quantity for ${row.variant.sku}`}
                        onChange={e => setLines(p => p.map(item => item.variantId === line.variantId ? { ...item, quantity: e.target.valueAsNumber } : item))} /></td>
                      <td className="inv-num"><strong>{Number.isNaN(prev.nextAvail) ? '—' : prev.nextAvail}</strong></td>
                      <td><button type="button" className="admin-icon" aria-label={`Remove ${row.variant.sku}`} onClick={() => setLines(p => p.filter(i => i.variantId !== line.variantId))}><Trash2 size={15} /></button></td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
          </>}
        </Section>
      </div>

      <aside className="catalog-form-side">
        <Section title="Adjustment details">
          <Field label="Inventory location">
            <select value={locationId} onChange={e => setLocationId(e.target.value)}>
              {activeLocations.map(l => <option key={l.id} value={l.id}>{l.name} ({l.code})</option>)}
            </select>
          </Field>
          <Field label="Adjustment type">
            <select value={type} onChange={e => setType(e.target.value as AdjustmentType)}>
              {adjustmentTypes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Reason">
            <select value={reason} onChange={e => setReason(e.target.value as AdjustmentReason)}>
              {adjustmentReasons.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Reference number (optional)">
            <input value={externalRef} maxLength={120} placeholder="e.g. PO-2026-014" onChange={e => setExternalRef(e.target.value)} />
          </Field>
          <Field label="Internal notes (optional)">
            <textarea rows={3} value={notes} maxLength={1000} onChange={e => setNotes(e.target.value)} />
          </Field>
        </Section>
      </aside>
    </div>

    {confirmOpen && <ConfirmDialog
      title="Confirm stock adjustment"
      action="Apply adjustment"
      cancel={() => setConfirmOpen(false)}
      confirm={() => void submitAdjustment()}
      pending={pending}
    >
      <p>Location: <strong>{locName}</strong> · Reason: <strong>{adjustmentReasons.find(([k]) => k === reason)?.[1]}</strong></p>
      <table className="inv-preview-table">
        <thead><tr><th>SKU</th><th className="inv-num">Current</th><th className="inv-num">Change</th><th className="inv-num">Result</th></tr></thead>
        <tbody>
          {lines.map(line => {
            const row = allVariants.find(r => r.variant.id === line.variantId);
            const p = previewResult(line.variantId, line.quantity);
            return <tr key={line.variantId}>
              <td><code>{row?.variant.sku}</code></td>
              <td className="inv-num">{p.prevAvail}</td>
              <td className="inv-num"><DeltaMark value={p.delta} /></td>
              <td className="inv-num"><strong>{p.nextAvail}</strong></td>
            </tr>;
          })}
        </tbody>
      </table>
    </ConfirmDialog>}
  </div>;
}
