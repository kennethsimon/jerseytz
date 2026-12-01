import { randomUUID } from 'node:crypto';
import type { Catalogue, ManagedProduct, Variant } from '../catalogue/model.ts';
import { productLeague } from '../catalogue/model.ts';
import {
  availableUnits,
  balanceAt,
  type AdjustmentReason,
  type AdjustmentType,
  type InventoryBalance,
  type InventoryLocation,
  type InventoryMovement,
  type InventorySettings,
  type InventoryState,
  type LocationType,
  type MovementType,
  type StockCount,
  type StockCountLine,
  type StockCountStatus,
  type StockPolicy,
  type VariantInventoryConfig,
} from './model.ts';

export class InventoryError extends Error {
  status: number;
  conflicts?: { variantId: string; sku: string; expectedOnHand: number; currentOnHand: number }[];
  constructor(
    message: string,
    status = 400,
    conflicts?: { variantId: string; sku: string; expectedOnHand: number; currentOnHand: number }[],
  ) {
    super(message);
    this.status = status;
    this.conflicts = conflicts;
  }
}

const natural = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000;

function findVariant(
  catalogue: Catalogue,
  variantId: string,
): { product: ManagedProduct; variant: Variant } {
  for (const product of catalogue.products) {
    const variant = product.variants.find(row => row.id === variantId);
    if (variant) return { product, variant };
  }
  throw new InventoryError('The selected variant no longer exists in the catalogue.', 404);
}

function findLocation(state: InventoryState, locationId: string): InventoryLocation {
  const location = state.locations.find(row => row.id === locationId);
  if (!location) throw new InventoryError('Select a valid inventory location.', 404);
  return location;
}

function upsertBalance(state: InventoryState, next: InventoryBalance) {
  const index = state.balances.findIndex(
    row => row.variantId === next.variantId && row.locationId === next.locationId,
  );
  if (index >= 0) state.balances[index] = next;
  else state.balances.push(next);
}

function ensureTrackedConfig(
  state: InventoryState,
  variant: Variant,
  locationId: string,
): VariantInventoryConfig {
  const index = state.configs.findIndex(row => row.variantId === variant.id);
  if (index >= 0) {
    const existing = state.configs[index];
    if (!existing.tracked) {
      const updated = {
        ...existing,
        tracked: true,
        lowStockThreshold: existing.lowStockThreshold ?? state.settings.defaultLowStockThreshold,
      };
      state.configs[index] = updated;
      return updated;
    }
    return existing;
  }
  const created: VariantInventoryConfig = {
    variantId: variant.id,
    tracked: true,
    lowStockThreshold: variant.threshold ?? state.settings.defaultLowStockThreshold,
    reorderQuantity: state.settings.defaultReorderQuantity,
    policy: 'deny',
    primaryLocationId: locationId,
  };
  state.configs.push(created);
  return created;
}

function nextRef(state: InventoryState, prefix: string): string {
  state.sequence += 1;
  return `${prefix}-${state.sequence}`;
}

function recordKey(state: InventoryState, key?: string): boolean {
  if (!key) return false;
  if (state.processedKeys.includes(key)) return true;
  state.processedKeys = [key, ...state.processedKeys].slice(0, 200);
  return false;
}

export type AdjustmentLineInput = {
  variantId: string;
  quantity: number;
};

export type AdjustmentInput = {
  idempotencyKey?: string;
  locationId: string;
  type: AdjustmentType;
  reason: AdjustmentReason;
  externalRef?: string;
  notes?: string;
  lines: AdjustmentLineInput[];
};

const movementForAdjustment: Record<AdjustmentType, MovementType> = {
  receive: 'received',
  remove: 'removed',
  set: 'correction',
  damage: 'damaged',
  restore: 'restored',
  correct: 'correction',
};

export function applyAdjustment(
  current: InventoryState,
  catalogue: Catalogue,
  input: AdjustmentInput,
): InventoryState {
  if (!input.lines.length) throw new InventoryError('Select at least one variant to adjust.');
  const state = structuredClone(current);
  if (recordKey(state, input.idempotencyKey)) return current;

  const location = findLocation(state, input.locationId);
  if (!location.active)
    throw new InventoryError(
      `Location "${location.name}" is inactive. Reactivate it before adjusting stock.`,
    );

  const now = new Date().toISOString();
  const seen = new Set<string>();

  for (const line of input.lines) {
    if (seen.has(line.variantId))
      throw new InventoryError('Each variant can only appear once in a single adjustment.');
    seen.add(line.variantId);
    if (!natural(line.quantity))
      throw new InventoryError('Quantities must be non-negative whole numbers.');
    if (input.type !== 'set' && line.quantity <= 0)
      throw new InventoryError('Adjustment quantity must be greater than zero.');

    const { product, variant } = findVariant(catalogue, line.variantId);
    ensureTrackedConfig(state, variant, location.id);

    const prev = balanceAt(state, variant.id, location.id);
    const prevAvailable = availableUnits(prev);
    const next: InventoryBalance = { ...prev, updatedAt: now };
    let delta = 0;

    if (input.type === 'receive') {
      next.onHand = prev.onHand + line.quantity;
      delta = line.quantity;
    } else if (input.type === 'remove') {
      if (line.quantity > prevAvailable) {
        throw new InventoryError(
          `Cannot remove ${line.quantity} of ${variant.sku}; only ${prevAvailable} available at ${location.name}.`,
        );
      }
      next.onHand = prev.onHand - line.quantity;
      delta = -line.quantity;
    } else if (input.type === 'set') {
      const committed = prev.reserved + prev.unavailable;
      if (line.quantity < committed) {
        throw new InventoryError(
          `Cannot set ${variant.sku} on-hand to ${line.quantity}; ${committed} units are reserved or unavailable.`,
        );
      }
      next.onHand = line.quantity;
      delta = next.onHand - prev.onHand;
    } else if (input.type === 'damage') {
      if (line.quantity > prevAvailable) {
        throw new InventoryError(
          `Cannot mark ${line.quantity} of ${variant.sku} damaged; only ${prevAvailable} sellable units available.`,
        );
      }
      next.unavailable = prev.unavailable + line.quantity;
      delta = -line.quantity;
    } else if (input.type === 'restore') {
      if (line.quantity > prev.unavailable) {
        throw new InventoryError(
          `Cannot restore ${line.quantity} of ${variant.sku}; only ${prev.unavailable} unavailable units recorded.`,
        );
      }
      next.unavailable = prev.unavailable - line.quantity;
      delta = line.quantity;
    } else if (input.type === 'correct') {
      const committed = prev.reserved + prev.unavailable;
      if (line.quantity < committed) {
        throw new InventoryError(
          `Corrected quantity for ${variant.sku} (${line.quantity}) cannot be less than reserved + unavailable (${committed}).`,
        );
      }
      next.onHand = line.quantity;
      delta = next.onHand - prev.onHand;
    }

    const nextAvailable = availableUnits(next);
    if (
      next.onHand < 0 ||
      next.reserved < 0 ||
      next.unavailable < 0 ||
      next.reserved + next.unavailable > next.onHand
    ) {
      throw new InventoryError(`Invalid resulting stock balance for ${variant.sku}.`);
    }

    upsertBalance(state, next);

    const movement: InventoryMovement = {
      id: randomUUID(),
      reference: nextRef(state, 'MOV'),
      date: now,
      productId: product.id,
      productName: product.name,
      variantId: variant.id,
      size: variant.size,
      sku: variant.sku,
      locationId: location.id,
      locationName: location.name,
      type: movementForAdjustment[input.type],
      delta,
      previousOnHand: prev.onHand,
      newOnHand: next.onHand,
      previousAvailable: prevAvailable,
      newAvailable: nextAvailable,
      performedBy: 'Local development',
      reason: input.reason,
      externalRef: (input.externalRef ?? '').trim().slice(0, 120),
      notes: (input.notes ?? '').trim().slice(0, 1000),
    };
    state.movements.unshift(movement);
  }

  return state;
}

export type TransferInput = {
  idempotencyKey?: string;
  sourceLocationId: string;
  destinationLocationId: string;
  reference?: string;
  notes?: string;
  lines: { variantId: string; quantity: number }[];
};

export function applyTransfer(
  current: InventoryState,
  catalogue: Catalogue,
  input: TransferInput,
): InventoryState {
  if (!input.lines.length) throw new InventoryError('Select at least one variant to transfer.');
  if (input.sourceLocationId === input.destinationLocationId) {
    throw new InventoryError('Source and destination locations must be different.');
  }
  const state = structuredClone(current);
  if (recordKey(state, input.idempotencyKey)) return current;

  const source = findLocation(state, input.sourceLocationId);
  const destination = findLocation(state, input.destinationLocationId);
  if (!source.active || !destination.active) {
    throw new InventoryError(
      'Both source and destination locations must be active to transfer stock.',
    );
  }

  const now = new Date().toISOString();
  const transferRef = (input.reference ?? '').trim().slice(0, 120) || nextRef(state, 'TRF');
  const seen = new Set<string>();

  for (const line of input.lines) {
    if (seen.has(line.variantId))
      throw new InventoryError('Each variant can appear once per transfer.');
    seen.add(line.variantId);
    if (!natural(line.quantity) || line.quantity <= 0)
      throw new InventoryError('Transfer quantity must be a positive whole number.');

    const { product, variant } = findVariant(catalogue, line.variantId);
    ensureTrackedConfig(state, variant, destination.id);

    const srcPrev = balanceAt(state, variant.id, source.id);
    const srcAvail = availableUnits(srcPrev);
    if (line.quantity > srcAvail) {
      throw new InventoryError(
        `Insufficient available stock for ${variant.sku} at ${source.name} (${srcAvail} available).`,
      );
    }

    const dstPrev = balanceAt(state, variant.id, destination.id);
    const dstAvail = availableUnits(dstPrev);

    const srcNext: InventoryBalance = {
      ...srcPrev,
      onHand: srcPrev.onHand - line.quantity,
      updatedAt: now,
    };
    const dstNext: InventoryBalance = {
      ...dstPrev,
      onHand: dstPrev.onHand + line.quantity,
      updatedAt: now,
    };

    upsertBalance(state, srcNext);
    upsertBalance(state, dstNext);

    const common = {
      date: now,
      productId: product.id,
      productName: product.name,
      variantId: variant.id,
      size: variant.size,
      sku: variant.sku,
      performedBy: 'Local development',
      reason: 'transfer' as const,
      externalRef: transferRef,
      notes: (input.notes ?? '').trim().slice(0, 1000),
    };

    state.movements.unshift(
      {
        ...common,
        id: randomUUID(),
        reference: nextRef(state, 'MOV'),
        locationId: destination.id,
        locationName: destination.name,
        type: 'transfer-in',
        delta: line.quantity,
        previousOnHand: dstPrev.onHand,
        newOnHand: dstNext.onHand,
        previousAvailable: dstAvail,
        newAvailable: availableUnits(dstNext),
      },
      {
        ...common,
        id: randomUUID(),
        reference: nextRef(state, 'MOV'),
        locationId: source.id,
        locationName: source.name,
        type: 'transfer-out',
        delta: -line.quantity,
        previousOnHand: srcPrev.onHand,
        newOnHand: srcNext.onHand,
        previousAvailable: srcAvail,
        newAvailable: availableUnits(srcNext),
      },
    );
  }

  return state;
}

export type BulkConfigInput = {
  variantIds: string[];
  tracked?: boolean;
  lowStockThreshold?: number | null;
  reorderQuantity?: number;
  policy?: StockPolicy;
  primaryLocationId?: string;
  incoming?: { locationId: string; quantity: number };
};

export function applyBulkConfig(
  current: InventoryState,
  catalogue: Catalogue,
  input: BulkConfigInput,
): InventoryState {
  if (!input.variantIds.length) throw new InventoryError('Select at least one variant to update.');
  if (
    input.lowStockThreshold !== undefined &&
    input.lowStockThreshold !== null &&
    !natural(input.lowStockThreshold)
  ) {
    throw new InventoryError('Low-stock threshold must be a non-negative whole number.');
  }
  if (input.reorderQuantity !== undefined && !natural(input.reorderQuantity)) {
    throw new InventoryError('Reorder quantity must be a non-negative whole number.');
  }
  if (input.incoming && !natural(input.incoming.quantity)) {
    throw new InventoryError('Incoming quantity must be a non-negative whole number.');
  }

  const state = structuredClone(current);
  if (input.primaryLocationId) findLocation(state, input.primaryLocationId);
  if (input.incoming) findLocation(state, input.incoming.locationId);

  const now = new Date().toISOString();

  for (const variantId of new Set(input.variantIds)) {
    const { variant } = findVariant(catalogue, variantId);
    const index = state.configs.findIndex(row => row.variantId === variantId);
    const existing: VariantInventoryConfig =
      index >= 0
        ? state.configs[index]
        : {
            variantId,
            tracked: variant.tracked,
            lowStockThreshold: variant.tracked
              ? variant.threshold
              : state.settings.defaultLowStockThreshold,
            reorderQuantity: state.settings.defaultReorderQuantity,
            policy: 'deny',
            primaryLocationId: state.settings.defaultLocationId,
          };
    const next: VariantInventoryConfig = {
      ...existing,
      ...(input.tracked !== undefined ? { tracked: input.tracked } : {}),
      ...(input.lowStockThreshold !== undefined
        ? { lowStockThreshold: input.lowStockThreshold }
        : {}),
      ...(input.reorderQuantity !== undefined ? { reorderQuantity: input.reorderQuantity } : {}),
      ...(input.policy !== undefined ? { policy: input.policy } : {}),
      ...(input.primaryLocationId !== undefined
        ? { primaryLocationId: input.primaryLocationId }
        : {}),
    };
    if (index >= 0) state.configs[index] = next;
    else state.configs.push(next);

    if (input.tracked === true && !state.balances.some(row => row.variantId === variantId)) {
      upsertBalance(state, {
        variantId,
        locationId: next.primaryLocationId,
        onHand: variant.quantity ?? 0,
        reserved: 0,
        unavailable: 0,
        incoming: 0,
        updatedAt: now,
      });
    }

    if (input.incoming) {
      const prev = balanceAt(state, variantId, input.incoming.locationId);
      upsertBalance(state, { ...prev, incoming: input.incoming.quantity, updatedAt: now });
    }
  }

  return state;
}

export type CreateStockCountInput = {
  locationId: string;
  scope: 'all-tracked' | 'selected';
  variantIds?: string[];
  category?: string;
  teamId?: string;
  brandId?: string;
  notes?: string;
};

export function createStockCount(
  current: InventoryState,
  catalogue: Catalogue,
  input: CreateStockCountInput,
): { state: InventoryState; count: StockCount } {
  const state = structuredClone(current);
  const location = findLocation(state, input.locationId);
  if (!location.active)
    throw new InventoryError('Cannot start a stock count for an inactive location.');

  const selectedSet = new Set(input.variantIds ?? []);
  const lines: StockCountLine[] = [];

  for (const product of catalogue.products) {
    if (input.category && product.category !== input.category) continue;
    if (input.teamId && product.teamId !== input.teamId) continue;
    if (input.brandId && product.brandId !== input.brandId) continue;

    for (const variant of product.variants) {
      const cfg = state.configs.find(row => row.variantId === variant.id);
      const isTracked = cfg ? cfg.tracked : variant.tracked && variant.quantity !== null;
      if (input.scope === 'all-tracked' && !isTracked) continue;
      if (input.scope === 'selected' && selectedSet.size > 0 && !selectedSet.has(variant.id))
        continue;

      const balance = balanceAt(state, variant.id, location.id);
      lines.push({
        variantId: variant.id,
        productId: product.id,
        productName: product.name,
        size: variant.size,
        sku: variant.sku,
        expectedOnHand: balance.onHand,
        countedOnHand: null,
        notes: '',
      });
    }
  }

  if (!lines.length) throw new InventoryError('No variants match this stock count selection.');

  const count: StockCount = {
    id: randomUUID(),
    reference: nextRef(state, 'CNT'),
    locationId: location.id,
    status: 'in-progress',
    notes: (input.notes ?? '').trim().slice(0, 1000),
    createdAt: new Date().toISOString(),
    completedAt: null,
    lines,
  };
  state.counts.unshift(count);
  return { state, count };
}

export function updateStockCount(
  current: InventoryState,
  countId: string,
  patch: {
    status?: Extract<StockCountStatus, 'draft' | 'in-progress' | 'ready-for-review' | 'cancelled'>;
    notes?: string;
    lines?: { variantId: string; countedOnHand: number | null; notes?: string }[];
  },
): InventoryState {
  const state = structuredClone(current);
  const count = state.counts.find(row => row.id === countId);
  if (!count) throw new InventoryError('Stock count not found.', 404);
  if (count.status === 'completed' || count.status === 'cancelled') {
    throw new InventoryError('Completed or cancelled stock counts are read-only.');
  }

  if (patch.notes !== undefined) count.notes = patch.notes.trim().slice(0, 1000);
  if (patch.lines) {
    for (const update of patch.lines) {
      const line = count.lines.find(row => row.variantId === update.variantId);
      if (!line) continue;
      if (update.countedOnHand !== null && !natural(update.countedOnHand)) {
        throw new InventoryError(
          `Counted quantity for ${line.sku} must be a non-negative whole number.`,
        );
      }
      line.countedOnHand = update.countedOnHand;
      if (update.notes !== undefined) line.notes = update.notes.trim().slice(0, 500);
    }
  }
  if (patch.status) count.status = patch.status;
  return state;
}

export function completeStockCount(
  current: InventoryState,
  catalogue: Catalogue,
  countId: string,
  options: { acknowledgeConflicts?: boolean; idempotencyKey?: string } = {},
): InventoryState {
  const state = structuredClone(current);
  if (recordKey(state, options.idempotencyKey)) return current;

  const count = state.counts.find(row => row.id === countId);
  if (!count) throw new InventoryError('Stock count not found.', 404);
  if (count.status === 'completed')
    throw new InventoryError('This stock count has already been completed.', 409);
  if (count.status === 'cancelled')
    throw new InventoryError('Cancelled stock counts cannot be completed.');

  const location = findLocation(state, count.locationId);
  if (!location.active)
    throw new InventoryError('Cannot complete a stock count for an inactive location.');

  const countedLines = count.lines.filter(line => line.countedOnHand !== null);
  if (!countedLines.length)
    throw new InventoryError('Enter at least one counted quantity before completing the count.');

  // Detect stock changes since the count snapshot
  const conflicts: {
    variantId: string;
    sku: string;
    expectedOnHand: number;
    currentOnHand: number;
  }[] = [];
  for (const line of countedLines) {
    const currentBalance = balanceAt(state, line.variantId, count.locationId);
    if (currentBalance.onHand !== line.expectedOnHand) {
      conflicts.push({
        variantId: line.variantId,
        sku: line.sku,
        expectedOnHand: line.expectedOnHand,
        currentOnHand: currentBalance.onHand,
      });
    }
  }
  if (conflicts.length && !options.acknowledgeConflicts) {
    throw new InventoryError(
      `Inventory changed for ${conflicts.length} variant${conflicts.length === 1 ? '' : 's'} after this count snapshot was created. Review the conflicts before applying.`,
      409,
      conflicts,
    );
  }

  const now = new Date().toISOString();
  for (const line of countedLines) {
    const counted = line.countedOnHand!;
    const prev = balanceAt(state, line.variantId, count.locationId);
    const committed = prev.reserved + prev.unavailable;
    if (counted < committed) {
      throw new InventoryError(
        `Counted quantity for ${line.sku} (${counted}) cannot be below reserved + unavailable (${committed}).`,
      );
    }
    const delta = counted - prev.onHand;
    const { product, variant } = findVariant(catalogue, line.variantId);
    ensureTrackedConfig(state, variant, location.id);

    const next: InventoryBalance = { ...prev, onHand: counted, updatedAt: now };
    upsertBalance(state, next);

    if (delta !== 0) {
      state.movements.unshift({
        id: randomUUID(),
        reference: nextRef(state, 'MOV'),
        date: now,
        productId: product.id,
        productName: product.name,
        variantId: variant.id,
        size: variant.size,
        sku: variant.sku,
        locationId: location.id,
        locationName: location.name,
        type: 'stock-count',
        delta,
        previousOnHand: prev.onHand,
        newOnHand: next.onHand,
        previousAvailable: availableUnits(prev),
        newAvailable: availableUnits(next),
        performedBy: 'Local development',
        reason: 'stock-count',
        externalRef: count.reference,
        notes: line.notes || count.notes,
      });
    }
  }

  count.status = 'completed';
  count.completedAt = now;
  return state;
}

export type SaveLocationInput = {
  id?: string;
  name: string;
  code: string;
  type: LocationType;
  region: string;
  district: string;
  street: string;
  contact: string;
  active: boolean;
  isDefault: boolean;
  notes: string;
};

export function saveLocation(current: InventoryState, input: SaveLocationInput): InventoryState {
  const name = input.name.trim();
  const code = input.code.trim().toUpperCase();
  if (!name || name.length > 120) throw new InventoryError('Enter a valid location name.');
  if (!/^[A-Z0-9][A-Z0-9-]{1,23}$/.test(code)) {
    throw new InventoryError('Location code must be 2–24 uppercase letters, digits, or hyphens.');
  }

  const state = structuredClone(current);
  const existingIndex = input.id ? state.locations.findIndex(row => row.id === input.id) : -1;
  if (
    state.locations.some((row, idx) => row.code.toUpperCase() === code && idx !== existingIndex)
  ) {
    throw new InventoryError(`Location code "${code}" is already in use.`);
  }
  if (input.isDefault && !input.active) {
    throw new InventoryError('The default fulfillment location must be active.');
  }

  const now = new Date().toISOString();
  const record: InventoryLocation =
    existingIndex >= 0
      ? {
          ...state.locations[existingIndex],
          name,
          code,
          type: input.type,
          region: input.region.trim(),
          district: input.district.trim(),
          street: input.street.trim(),
          contact: input.contact.trim(),
          active: input.active,
          isDefault: input.isDefault,
          notes: input.notes.trim(),
          updatedAt: now,
        }
      : {
          id: randomUUID(),
          name,
          code,
          type: input.type,
          region: input.region.trim(),
          district: input.district.trim(),
          street: input.street.trim(),
          contact: input.contact.trim(),
          active: input.active,
          isDefault: input.isDefault,
          notes: input.notes.trim(),
          createdAt: now,
          updatedAt: null,
        };

  if (existingIndex >= 0) state.locations[existingIndex] = record;
  else state.locations.push(record);

  if (record.isDefault) {
    for (const loc of state.locations) {
      if (loc.id !== record.id) loc.isDefault = false;
    }
    state.settings.defaultLocationId = record.id;
  } else if (!state.locations.some(loc => loc.isDefault)) {
    const fallback = state.locations.find(loc => loc.active);
    if (!fallback) throw new InventoryError('At least one active default location is required.');
    fallback.isDefault = true;
    state.settings.defaultLocationId = fallback.id;
  }

  return state;
}

export function deleteLocation(current: InventoryState, locationId: string): InventoryState {
  const state = structuredClone(current);
  const location = findLocation(state, locationId);
  if (location.isDefault)
    throw new InventoryError('Assign another default location before deleting this one.');
  if (
    state.balances.some(
      row =>
        row.locationId === locationId &&
        (row.onHand > 0 || row.reserved > 0 || row.unavailable > 0 || row.incoming > 0),
    )
  ) {
    throw new InventoryError('Transfer or zero out all stock at this location before deleting it.');
  }
  if (state.movements.some(row => row.locationId === locationId)) {
    throw new InventoryError(
      'Locations with movement history cannot be deleted. Deactivate it instead.',
    );
  }
  if (state.counts.some(row => row.locationId === locationId)) {
    throw new InventoryError(
      'Locations referenced by stock counts cannot be deleted. Deactivate it instead.',
    );
  }
  state.locations = state.locations.filter(row => row.id !== locationId);
  state.balances = state.balances.filter(row => row.locationId !== locationId);
  return state;
}

export function updateInventorySettings(
  current: InventoryState,
  next: InventorySettings,
): InventoryState {
  if (!natural(next.defaultLowStockThreshold) || !natural(next.defaultReorderQuantity)) {
    throw new InventoryError(
      'Default threshold and reorder quantity must be non-negative whole numbers.',
    );
  }
  const state = structuredClone(current);
  const loc = findLocation(state, next.defaultLocationId);
  if (!loc.active) throw new InventoryError('Default location must be active.');
  for (const row of state.locations) row.isDefault = row.id === loc.id;
  state.settings = { ...next };
  return state;
}

export function hasVariantHistory(state: InventoryState, variantId: string): boolean {
  return (
    state.movements.some(row => row.variantId === variantId) ||
    state.balances.some(
      row =>
        row.variantId === variantId && (row.onHand > 0 || row.reserved > 0 || row.unavailable > 0),
    )
  );
}

export function syncCatalogueWithInventory(catalogue: Catalogue, state: InventoryState): Catalogue {
  const next = structuredClone(catalogue);
  for (const product of next.products) {
    for (const variant of product.variants) {
      const cfg = state.configs.find(row => row.variantId === variant.id);
      const balances = state.balances.filter(row => row.variantId === variant.id);
      if (!cfg && !balances.length) continue;
      const tracked = cfg ? cfg.tracked : variant.tracked;
      variant.tracked = tracked;
      if (cfg?.lowStockThreshold !== null && cfg?.lowStockThreshold !== undefined) {
        variant.threshold = cfg.lowStockThreshold;
      }
      if (tracked) {
        variant.quantity = balances.reduce((sum, row) => sum + availableUnits(row), 0);
      } else {
        variant.quantity = null;
      }
    }
  }
  return next;
}

export function countSummary(count: StockCount) {
  let counted = 0;
  let uncounted = 0;
  let matching = 0;
  let positive = 0;
  let negative = 0;
  let netAdjustment = 0;
  for (const line of count.lines) {
    if (line.countedOnHand === null) {
      uncounted += 1;
      continue;
    }
    counted += 1;
    const diff = line.countedOnHand - line.expectedOnHand;
    netAdjustment += diff;
    if (diff === 0) matching += 1;
    else if (diff > 0) positive += 1;
    else negative += 1;
  }
  return {
    total: count.lines.length,
    counted,
    uncounted,
    matching,
    positive,
    negative,
    netAdjustment,
  };
}

export function filterCatalogueByStock(catalogue: Catalogue, state: InventoryState) {
  return {
    catalogue,
    state,
    leagueFor: (product: ManagedProduct) => productLeague(product, catalogue),
  };
}
