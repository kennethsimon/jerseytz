'use client';

import { useState, type ReactNode } from 'react';
import { useModalDialog } from '../useModalDialog';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import { stockStatusLabels, type InventoryState, type StockStatus } from '../../lib/inventory/model';
import { csvImportTemplate, parseInventoryCsvImport, type CsvImportPreviewRow } from '../../lib/inventory/csv';

export const inventoryNav = [
  { href: '/admin/inventory', label: 'Overview', exact: true },
  { href: '/admin/inventory/adjustments', label: 'Adjustments' },
  { href: '/admin/inventory/movements', label: 'Movements' },
  { href: '/admin/inventory/low-stock', label: 'Low stock' },
  { href: '/admin/inventory/stock-counts', label: 'Stock counts' },
  { href: '/admin/inventory/locations', label: 'Locations' },
  { href: '/admin/inventory/settings', label: 'Settings' },
] as const;

export function InventorySubnav({ lowStockCount }: { lowStockCount?: number }) {
  const path = usePathname();
  return <nav className="inv-subnav" aria-label="Inventory sections">
    {inventoryNav.map(item => {
      const active = 'exact' in item && item.exact
        ? path === item.href
        : path === item.href || path.startsWith(item.href + '/');
      return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}>
        {item.label}
        {item.href === '/admin/inventory/low-stock' && lowStockCount !== undefined && lowStockCount > 0 &&
          <span className="inv-subnav-badge">{lowStockCount}</span>}
      </Link>;
    })}
  </nav>;
}

export function StockBadge({ status }: { status: StockStatus }) {
  const tone = status === 'in-stock' ? 'success'
    : status === 'low-stock' ? 'warning'
      : status === 'out-of-stock' ? 'danger'
        : 'neutral';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{stockStatusLabels[status]}</span>;
}

export function DeltaMark({ value }: { value: number }) {
  const sign = value > 0 ? 'pos' : value < 0 ? 'neg' : 'zero';
  return <span className="inv-delta" data-sign={sign}>{value > 0 ? `+${value}` : String(value)}</span>;
}

export function downloadText(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type InventoryApiResult = {
  ok: boolean;
  inventory?: InventoryState;
  catalogue?: Catalogue;
  createdCountId?: string;
  error?: string;
  conflicts?: { variantId: string; sku: string; expectedOnHand: number; currentOnHand: number }[];
};

export function useInventoryMutation(
  initialInventory: InventoryState,
  initialCatalogue: Catalogue,
) {
  const [inventory, setInventory] = useState(initialInventory);
  const [catalogue, setCatalogue] = useState(initialCatalogue);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const router = useRouter();

  async function mutate(action: string, payload: unknown, successMessage: string): Promise<InventoryApiResult> {
    if (pending) return { ok: false, error: 'An inventory operation is already in progress.' };
    setPending(true);
    setNotice(undefined);
    try {
      const response = await fetch('/admin-api/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: inventory.revision, action, payload }),
      });
      const result = await response.json();
      if (!response.ok) {
        const message = result.error || 'Inventory update failed.';
        setNotice({ text: message, error: true });
        return { ok: false, error: message, conflicts: result.conflicts };
      }
      setInventory(result.inventory);
      if (result.catalogue) setCatalogue(result.catalogue);
      setNotice({ text: successMessage });
      router.refresh();
      return { ok: true, inventory: result.inventory, catalogue: result.catalogue, createdCountId: result.createdCountId };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Inventory update failed.';
      setNotice({ text: message, error: true });
      return { ok: false, error: message };
    } finally {
      setPending(false);
    }
  }

  const feedback = notice && (
    <div className={`catalog-feedback ${notice.error ? 'catalog-alert' : ''}`} role={notice.error ? 'alert' : 'status'}>
      {notice.text}
    </div>
  );

  return { inventory, catalogue, pending, feedback, mutate, setNotice };
}

export function Drawer({ title, onClose, footer, children }: {
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const dialog = useModalDialog();

  return <dialog className="inv-drawer" ref={dialog} aria-label={title}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="inv-drawer-inner">
      <header className="inv-drawer-header">
        <h2>{title}</h2>
        <button type="button" className="admin-icon" aria-label={`Close ${title}`} onClick={onClose}><X size={18} /></button>
      </header>
      <div className="inv-drawer-body">{children}</div>
      {footer && <footer className="inv-drawer-footer">{footer}</footer>}
    </div>
  </dialog>;
}

export function CsvImportModal({ catalogue, inventory, pending, onClose, onApply }: {
  catalogue: Catalogue;
  inventory: InventoryState;
  pending: boolean;
  onClose: () => void;
  onApply: (groups: { locationId: string; lines: { variantId: string; quantity: number }[] }[]) => Promise<void>;
}) {
  const [preview, setPreview] = useState<{ rows: CsvImportPreviewRow[]; validCount: number; errorCount: number }>();

  async function handleFile(file: File) {
    const text = await file.text();
    setPreview(parseInventoryCsvImport(text, catalogue, inventory));
  }

  async function submit() {
    if (!preview || preview.errorCount > 0 || preview.validCount === 0) return;
    const byLocation = new Map<string, { variantId: string; quantity: number }[]>();
    for (const row of preview.rows) {
      if (row.error || !row.locationId || !row.variantId || row.proposedOnHand === undefined) continue;
      const list = byLocation.get(row.locationId) ?? [];
      list.push({ variantId: row.variantId, quantity: row.proposedOnHand });
      byLocation.set(row.locationId, list);
    }
    await onApply(Array.from(byLocation, ([locationId, lines]) => ({ locationId, lines })));
  }

  return <Drawer
    title="Import inventory CSV"
    onClose={onClose}
    footer={<>
      <button type="button" className="catalog-button" onClick={onClose} disabled={pending}>Cancel</button>
      <button type="button" className="catalog-button catalog-primary" disabled={pending || !preview || preview.errorCount > 0 || preview.validCount === 0} onClick={() => void submit()}>
        {pending ? 'Importing…' : `Apply ${preview?.validCount ?? 0} changes`}
      </button>
    </>}
  >
    <p className="catalog-muted">Upload a CSV with columns <code>sku,location_code,on_hand</code>. Every imported quantity change generates an immutable inventory movement record.</p>
    <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
      <button type="button" className="catalog-button" onClick={() => downloadText('jerseytz-inventory-template.csv', csvImportTemplate(catalogue, inventory))}>
        Download CSV template
      </button>
      <label className="catalog-button catalog-primary" style={{ cursor: 'pointer' }}>
        Choose CSV file
        <input hidden type="file" accept=".csv,text/csv" onChange={event => {
          const picked = event.target.files?.[0];
          if (picked) void handleFile(picked);
          event.target.value = '';
        }} />
      </label>
    </div>
    {preview && <>
      <p className={preview.errorCount ? 'catalog-feedback catalog-alert' : 'catalog-feedback'}>
        {preview.validCount} valid row{preview.validCount === 1 ? '' : 's'}, {preview.errorCount} error{preview.errorCount === 1 ? '' : 's'}.
      </p>
      <div className="admin-table-scroll">
        <table className="inv-preview-table">
          <thead><tr><th>Line</th><th>SKU</th><th>Location</th><th>Current</th><th>New</th><th>Status</th></tr></thead>
          <tbody>
            {preview.rows.map(row => <tr key={`${row.line}-${row.sku}`}>
              <td>{row.line}</td>
              <td>{row.sku || '—'}</td>
              <td>{row.locationName ?? row.locationCode}</td>
              <td className="inv-num">{row.currentOnHand ?? '—'}</td>
              <td className="inv-num">{row.proposedOnHand ?? '—'}</td>
              <td>{row.error ? <span className="catalog-text-danger">{row.error}</span> : <DeltaMark value={row.delta ?? 0} />}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </>}
  </Drawer>;
}
