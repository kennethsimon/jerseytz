import type { Catalogue } from '../catalogue/model.ts';
import {
  availableUnits,
  balanceAt,
  listVariantInventory,
  type InventoryMovement,
  type InventoryState,
  type VariantInventoryRow,
} from './model.ts';

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(headers: readonly string[], rows: (string | number | null | undefined)[][]): string {
  return [headers.map(csvCell).join(','), ...rows.map(row => row.map(csvCell).join(','))].join(
    '\r\n',
  );
}

export function exportInventoryCsv(rows: VariantInventoryRow[]): string {
  const headers = [
    'Product name',
    'Variant',
    'SKU',
    'Location',
    'On-hand quantity',
    'Reserved quantity',
    'Unavailable quantity',
    'Available quantity',
    'Incoming quantity',
    'Low-stock threshold',
    'Status',
  ];
  const data: (string | number | null)[][] = [];
  for (const row of rows) {
    if (row.locationBreakdown.length <= 1) {
      const loc = row.locationBreakdown[0]?.location.name ?? 'All locations';
      data.push([
        row.product.name,
        row.variant.size,
        row.variant.sku,
        loc,
        row.tracked ? row.onHand : '',
        row.tracked ? row.reserved : '',
        row.tracked ? row.unavailable : '',
        row.tracked ? row.available : '',
        row.tracked ? row.incoming : '',
        row.threshold ?? '',
        row.status,
      ]);
    } else {
      for (const entry of row.locationBreakdown) {
        data.push([
          row.product.name,
          row.variant.size,
          row.variant.sku,
          entry.location.name,
          row.tracked ? entry.balance.onHand : '',
          row.tracked ? entry.balance.reserved : '',
          row.tracked ? entry.balance.unavailable : '',
          row.tracked ? entry.available : '',
          row.tracked ? entry.balance.incoming : '',
          row.threshold ?? '',
          row.status,
        ]);
      }
    }
  }
  return toCsv(headers, data);
}

export function exportReplenishmentCsv(rows: VariantInventoryRow[]): string {
  const headers = [
    'Product name',
    'Variant',
    'SKU',
    'Available quantity',
    'Low-stock threshold',
    'Reorder quantity',
    'Incoming quantity',
    'Status',
  ];
  return toCsv(
    headers,
    rows.map(row => [
      row.product.name,
      row.variant.size,
      row.variant.sku,
      row.available,
      row.threshold ?? '',
      row.reorderQuantity,
      row.incoming,
      row.status,
    ]),
  );
}

export function exportMovementsCsv(movements: InventoryMovement[]): string {
  const headers = [
    'Reference',
    'Date',
    'Product',
    'Variant',
    'SKU',
    'Movement type',
    'Quantity change',
    'Previous on-hand',
    'New on-hand',
    'Previous available',
    'New available',
    'Location',
    'Performed by',
    'Reason',
    'External reference',
    'Notes',
  ];
  return toCsv(
    headers,
    movements.map(row => [
      row.reference,
      row.date,
      row.productName,
      row.size,
      row.sku,
      row.type,
      row.delta,
      row.previousOnHand,
      row.newOnHand,
      row.previousAvailable,
      row.newAvailable,
      row.locationName,
      row.performedBy,
      row.reason,
      row.externalRef,
      row.notes,
    ]),
  );
}

export function csvImportTemplate(catalogue: Catalogue, state: InventoryState): string {
  const defaultLoc = state.locations.find(loc => loc.isDefault) ?? state.locations[0];
  const rows = listVariantInventory(catalogue, state).slice(0, 5);
  return toCsv(
    ['sku', 'location_code', 'on_hand'],
    rows.map(row => [
      row.variant.sku,
      defaultLoc?.code ?? 'DEV-MAIN',
      row.tracked ? row.onHand : 0,
    ]),
  );
}

export type CsvImportPreviewRow = {
  line: number;
  sku: string;
  locationCode: string;
  variantId?: string;
  productName?: string;
  size?: string;
  locationId?: string;
  locationName?: string;
  currentOnHand?: number;
  proposedOnHand?: number;
  delta?: number;
  error?: string;
};

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some(value => value !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some(value => value !== '')) rows.push(row);
  return rows;
}

export function parseInventoryCsvImport(
  text: string,
  catalogue: Catalogue,
  state: InventoryState,
): { rows: CsvImportPreviewRow[]; validCount: number; errorCount: number } {
  const parsed = parseCsvLines(text);
  if (parsed.length < 2) {
    return {
      rows: [
        {
          line: 1,
          sku: '',
          locationCode: '',
          error:
            'CSV must include header row (sku,location_code,on_hand) and at least one data row.',
        },
      ],
      validCount: 0,
      errorCount: 1,
    };
  }
  const headers = parsed[0].map(h => h.toLowerCase().replaceAll(' ', '_'));
  const skuIdx = headers.indexOf('sku');
  const locIdx = headers.indexOf('location_code');
  const qtyIdx = headers.indexOf('on_hand');
  if (skuIdx < 0 || locIdx < 0 || qtyIdx < 0) {
    return {
      rows: [
        {
          line: 1,
          sku: '',
          locationCode: '',
          error: 'Missing required columns: sku, location_code, on_hand.',
        },
      ],
      validCount: 0,
      errorCount: 1,
    };
  }

  const bySku = new Map<string, { productName: string; variantId: string; size: string }>();
  for (const product of catalogue.products) {
    for (const variant of product.variants) {
      bySku.set(variant.sku.trim().toUpperCase(), {
        productName: product.name,
        variantId: variant.id,
        size: variant.size,
      });
    }
  }
  const byCode = new Map(state.locations.map(loc => [loc.code.toUpperCase(), loc]));
  const seen = new Set<string>();
  const rows: CsvImportPreviewRow[] = [];

  for (let i = 1; i < parsed.length; i++) {
    const raw = parsed[i];
    const line = i + 1;
    const sku = (raw[skuIdx] ?? '').toUpperCase();
    const locationCode = (raw[locIdx] ?? '').toUpperCase();
    const qtyText = raw[qtyIdx] ?? '';
    const pairKey = `${sku}::${locationCode}`;

    if (!sku) {
      rows.push({ line, sku, locationCode, error: 'Missing SKU.' });
      continue;
    }
    if (!locationCode) {
      rows.push({ line, sku, locationCode, error: 'Missing location_code.' });
      continue;
    }
    if (seen.has(pairKey)) {
      rows.push({ line, sku, locationCode, error: 'Duplicate SKU and location row.' });
      continue;
    }
    seen.add(pairKey);

    const variant = bySku.get(sku);
    if (!variant) {
      rows.push({ line, sku, locationCode, error: `Unknown SKU "${sku}".` });
      continue;
    }
    const location = byCode.get(locationCode);
    if (!location) {
      rows.push({ line, sku, locationCode, error: `Unknown location code "${locationCode}".` });
      continue;
    }
    if (!location.active) {
      rows.push({ line, sku, locationCode, error: `Location "${location.name}" is inactive.` });
      continue;
    }
    if (!/^\d+$/.test(qtyText)) {
      rows.push({ line, sku, locationCode, error: 'on_hand must be a non-negative whole number.' });
      continue;
    }

    const proposedOnHand = Number(qtyText);
    if (!Number.isSafeInteger(proposedOnHand) || proposedOnHand > 1_000_000_000) {
      rows.push({ line, sku, locationCode, error: 'on_hand is out of range.' });
      continue;
    }

    const prev = balanceAt(state, variant.variantId, location.id);
    const committed = prev.reserved + prev.unavailable;
    if (proposedOnHand < committed) {
      rows.push({
        line,
        sku,
        locationCode,
        variantId: variant.variantId,
        productName: variant.productName,
        size: variant.size,
        locationId: location.id,
        locationName: location.name,
        currentOnHand: prev.onHand,
        proposedOnHand,
        error: `Cannot set on_hand below reserved + unavailable (${committed}).`,
      });
      continue;
    }

    rows.push({
      line,
      sku,
      locationCode,
      variantId: variant.variantId,
      productName: variant.productName,
      size: variant.size,
      locationId: location.id,
      locationName: location.name,
      currentOnHand: prev.onHand,
      proposedOnHand,
      delta: proposedOnHand - prev.onHand,
    });
  }

  const errorCount = rows.filter(r => r.error).length;
  return { rows, validCount: rows.length - errorCount, errorCount };
}

export function availableAtLocation(state: InventoryState, variantId: string, locationId: string) {
  return availableUnits(balanceAt(state, variantId, locationId));
}
