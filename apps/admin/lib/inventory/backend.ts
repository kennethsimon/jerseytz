import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import type { paths } from '@jerseytz/api-client/schema';
import type { Catalogue } from '../catalogue/model';
import { readBackendStaffAuthStage } from '../settings/server';
import {
  initialInventory,
  type InventoryState,
  type InventoryMovement,
  type IncomingTransfer,
  type StockCount,
} from './model';

type Auth = Extract<Awaited<ReturnType<typeof readBackendStaffAuthStage>>, { stage: 'full' }>;
type AdminInventoryPath = Extract<keyof paths, `/api/v1/admin/inventory${string}`>;
type BackendMovement = {
  id: string;
  reference: string;
  createdAt: string;
  variantId: string;
  locationId: string;
  movementType: string;
  delta: number;
  previousOnHand: number;
  newOnHand: number;
  previousAvailable: number;
  newAvailable: number;
  actorLabel: string;
  reason: InventoryMovement['reason'];
  externalRef: string;
  notes: string;
};
type BackendCount = Omit<StockCount, 'status' | 'lines'> & {
  status: string;
  items: {
    variantId: string;
    expectedOnHand: number;
    countedOnHand: number | null;
    notes: string;
  }[];
};
type Line = { variantId: string; quantity: number };

export class InventoryApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(
  auth: Auth,
  path: string,
  method = 'GET',
  body?: unknown,
  key?: string,
  origin?: string,
) {
  const base = (
    process.env.INTERNAL_API_BASE_URL ||
    process.env.JERSEYTZ_API_URL ||
    'http://127.0.0.1:3002'
  ).replace(/\/$/, '');
  const cookies = /(?:^|; )jtz_staff_csrf=([^;]+)/.exec(auth.cookieHeader);
  const response = await fetch(base + path, {
    method,
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
    headers: {
      Cookie: auth.cookieHeader,
      Accept: 'application/json',
      ...(origin && { Origin: origin }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(cookies && { 'X-CSRF-Token': decodeURIComponent(cookies[1]!) }),
      ...(key && { 'Idempotency-Key': key }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw new InventoryApiError(
      result.error?.message || result.message || 'Inventory request failed.',
      response.status,
    );
  return result as T;
}

async function pages<T>(auth: Auth, path: AdminInventoryPath): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= 100; page++) {
    const items = await request<T[]>(auth, `${path}?limit=100&page=${page}`);
    rows.push(...items);
    if (items.length < 100) return rows;
  }
  throw new InventoryApiError('Inventory exceeds the current workspace view limit.', 503);
}

const movements: Record<string, InventoryMovement['type']> = {
  'adjustment.receive': 'received',
  'adjustment.remove': 'removed',
  'adjustment.damage': 'damaged',
  'adjustment.restore': 'restored',
  'transfer.dispatch': 'transfer-out',
  'transfer.receive': 'transfer-in',
  'count.complete': 'stock-count',
  'reservation.reserve': 'reservation-created',
  'reservation.released': 'reservation-released',
  'reservation.expired': 'reservation-released',
  'reservation.consumed': 'order-fulfilled',
};

export async function apiInventoryWorkspace(auth: Auth) {
  const [catalogue, locations, balances, ledger, counts, transfers, policy] = await Promise.all([
    request<Catalogue>(auth, '/api/v1/admin/catalogue/workspace'),
    request<InventoryState['locations']>(auth, '/api/v1/admin/inventory/locations'),
    pages<InventoryState['balances'][number] & { verified: boolean }>(
      auth,
      '/api/v1/admin/inventory',
    ),
    pages<BackendMovement>(auth, '/api/v1/admin/inventory/movements'),
    pages<BackendCount>(auth, '/api/v1/admin/inventory/stock-counts'),
    pages<IncomingTransfer>(auth, '/api/v1/admin/inventory/transfers'),
    request<Partial<InventoryState['settings']> | null>(auth, '/api/v1/admin/inventory/policy'),
  ]);
  const inventory: InventoryState = initialInventory();
  type StockConfig = { reorderQuantity?: number; stockPolicy?: 'deny' | 'allow-backorder' };
  inventory.transfers = transfers;
  if (policy) inventory.settings = { ...inventory.settings, ...policy };
  inventory.locations = locations;
  inventory.balances = balances.filter(balance => balance.verified);
  inventory.settings.defaultLocationId =
    locations.find(location => location.isDefault && location.active)?.id ??
    locations.find(location => location.active)?.id ??
    '';
  inventory.settings.unverifiedBehavior = 'require-initialization';
  const products = new Map(
    catalogue.products.flatMap(product =>
      product.variants.map(
        variant =>
          [
            variant.id,
            {
              productId: product.id,
              productName: product.name,
              sku: variant.sku,
              size: variant.size,
            },
          ] as const,
      ),
    ),
  );
  inventory.configs = catalogue.products.flatMap(product =>
    product.variants.map(variant => ({
      variantId: variant.id,
      tracked: variant.tracked,
      lowStockThreshold: variant.threshold,
      reorderQuantity: (variant as StockConfig).reorderQuantity ?? 10,
      policy: (variant as StockConfig).stockPolicy ?? 'deny',
      primaryLocationId: inventory.settings.defaultLocationId,
    })),
  );
  const fallback = { productId: '', productName: 'Archived jersey', sku: '', size: '' };
  inventory.movements = ledger.map(row => ({
    ...row,
    ...(products.get(row.variantId) ?? fallback),
    type: movements[row.movementType] ?? 'correction',
    date: row.createdAt,
    performedBy: row.actorLabel,
    locationName: locations.find(location => location.id === row.locationId)?.name ?? '',
  }));
  inventory.counts = counts.map(row => ({
    ...row,
    status: row.status.replaceAll('_', '-') as StockCount['status'],
    lines: row.items.map(line => ({ ...line, ...(products.get(line.variantId) ?? fallback) })),
  }));
  inventory.revision = createHash('sha256')
    .update(JSON.stringify(inventory))
    .digest()
    .readUIntBE(0, 6);
  return { catalogue, inventory };
}

export async function mutateApiInventory(
  auth: Auth,
  origin: string,
  action: string,
  payload: Record<string, unknown>,
) {
  const root = '/api/v1/admin/inventory';
  const key = typeof payload.idempotencyKey === 'string' ? payload.idempotencyKey : randomUUID();
  const send = <T>(suffix: string, body: unknown, method = 'POST', operationKey = key) =>
    request<T>(auth, root + suffix, method, body, operationKey, origin);
  let createdCountId: string | undefined;
  switch (action) {
    case 'adjust': {
      if (!Array.isArray(payload.lines)) throw new InventoryApiError('Provide stock lines.', 400);
      await send('/adjustments', {
        locationId: payload.locationId,
        reason: payload.reason,
        notes: payload.notes,
        externalRef: payload.externalRef,
        items: (payload.lines as Line[]).map(line => ({ ...line, operation: payload.type })),
      });
      break;
    }
    case 'bulk-config':
      await send(
        '/variants/config',
        {
          variantIds: payload.variantIds,
          lowStockThreshold: payload.lowStockThreshold,
          reorderQuantity: payload.reorderQuantity,
          tracked: payload.tracked,
          policy: payload.policy,
        },
        'PATCH',
      );
      break;
    case 'settings-save':
      await send(
        '/policy',
        {
          defaultLowStockThreshold: payload.defaultLowStockThreshold,
          defaultReorderQuantity: payload.defaultReorderQuantity,
          outOfStockBehavior: payload.outOfStockBehavior,
          showIncoming: payload.showIncoming,
          showUnavailable: payload.showUnavailable,
        },
        'PATCH',
      );
      break;
    case 'location-save': {
      const existing = typeof payload.id === 'string' && payload.id;
      const { id: _id, idempotencyKey: _key, ...body } = payload;
      if (existing) await send('/locations/' + encodeURIComponent(existing), body, 'PATCH');
      else await send('/locations', body);
      break;
    }
    case 'location-delete':
      await send(
        '/locations/' + encodeURIComponent(String(payload.locationId)),
        { active: false },
        'PATCH',
      );
      break;
    case 'transfer': {
      const transfer = await send<{ id: string }>('/transfers', {
        sourceLocationId: payload.sourceLocationId,
        destinationLocationId: payload.destinationLocationId,
        notes: payload.notes,
        items: payload.lines,
      });
      await send(
        '/transfers/' + encodeURIComponent(transfer.id) + '/dispatch',
        undefined,
        'POST',
        key,
      );
      break;
    }
    case 'transfer-receive':
      await send('/transfers/' + encodeURIComponent(String(payload.transferId)) + '/receive', {
        items: payload.lines,
      });
      break;
    case 'count-create': {
      const { catalogue } = await apiInventoryWorkspace(auth);
      const variantIds = Array.isArray(payload.variantIds)
        ? payload.variantIds
        : catalogue.products
            .filter(
              product =>
                (!payload.category || product.category === payload.category) &&
                (!payload.teamId || product.teamId === payload.teamId) &&
                (!payload.brandId || product.brandId === payload.brandId),
            )
            .flatMap(product =>
              product.variants
                .filter(variant => variant.tracked && variant.active)
                .map(variant => variant.id),
            );
      const count = await send<{ id: string }>('/stock-counts', {
        locationId: payload.locationId,
        notes: payload.notes,
        variantIds,
      });
      createdCountId = count.id;
      break;
    }
    case 'count-update':
    case 'count-cancel': {
      const patch =
        action === 'count-cancel'
          ? { status: 'cancelled' }
          : ((payload.patch ?? {}) as { status?: string; lines?: unknown });
      await send(
        '/stock-counts/' + encodeURIComponent(String(payload.countId)),
        {
          ...patch,
          status: patch.status?.replaceAll('-', '_'),
        },
        'PATCH',
      );
      break;
    }
    case 'count-complete': {
      const { inventory } = await apiInventoryWorkspace(auth);
      const count = inventory.counts.find(row => row.id === payload.countId);
      if (!count || count.lines.some(line => line.countedOnHand === null))
        throw new InventoryApiError('Enter all counted quantities before completing.', 400);
      await send('/stock-counts/' + encodeURIComponent(count.id) + '/complete', {
        items: count.lines.map(line => ({
          variantId: line.variantId,
          quantity: line.countedOnHand,
        })),
      });
      break;
    }
    default:
      throw new InventoryApiError('This action has no live inventory workflow yet.', 501);
  }
  return { ...(await apiInventoryWorkspace(auth)), createdCountId };
}
