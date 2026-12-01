import type { Catalogue, ManagedProduct, Variant } from '../catalogue/model.ts';
import { productLeague } from '../catalogue/model.ts';

export const locationTypes = [
  ['warehouse', 'Warehouse'],
  ['retail', 'Retail store'],
  ['fulfillment', 'Fulfillment centre'],
  ['pickup', 'Pickup point'],
  ['personalization', 'Personalization facility'],
  ['storage', 'Storage location'],
] as const;
export type LocationType = (typeof locationTypes)[number][0];

export type InventoryLocation = {
  id: string;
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
  createdAt: string;
  updatedAt: string | null;
};

export type InventoryBalance = {
  variantId: string;
  locationId: string;
  onHand: number;
  reserved: number;
  unavailable: number;
  incoming: number;
  updatedAt: string | null;
};

export type StockPolicy = 'deny' | 'allow-backorder';

export type VariantInventoryConfig = {
  variantId: string;
  tracked: boolean;
  lowStockThreshold: number | null;
  reorderQuantity: number;
  policy: StockPolicy;
  primaryLocationId: string;
};

export const movementTypes = [
  ['received', 'Stock received'],
  ['removed', 'Stock removed'],
  ['correction', 'Inventory correction'],
  ['reservation-created', 'Reservation created'],
  ['reservation-released', 'Reservation released'],
  ['order-fulfilled', 'Order fulfilled'],
  ['return-received', 'Return received'],
  ['damaged', 'Damaged stock'],
  ['restored', 'Sellable stock restored'],
  ['stock-count', 'Stock count adjustment'],
  ['transfer-out', 'Location transfer (out)'],
  ['transfer-in', 'Location transfer (in)'],
] as const;
export type MovementType = (typeof movementTypes)[number][0];

export const adjustmentTypes = [
  ['receive', 'Receive stock'],
  ['remove', 'Remove stock'],
  ['set', 'Set physical quantity'],
  ['damage', 'Mark as damaged'],
  ['restore', 'Restore sellable stock'],
  ['correct', 'Correct inventory discrepancy'],
] as const;
export type AdjustmentType = (typeof adjustmentTypes)[number][0];

export const adjustmentReasons = [
  ['new-stock', 'New stock received'],
  ['damaged', 'Damaged merchandise'],
  ['lost', 'Lost merchandise'],
  ['correction', 'Inventory correction'],
  ['customer-return', 'Customer return'],
  ['supplier-return', 'Supplier return'],
  ['stock-count', 'Physical stock count'],
  ['transfer', 'Location transfer'],
  ['other', 'Other'],
] as const;
export type AdjustmentReason = (typeof adjustmentReasons)[number][0];

export type InventoryMovement = {
  id: string;
  reference: string;
  date: string;
  productId: string;
  productName: string;
  variantId: string;
  size: string;
  sku: string;
  locationId: string;
  locationName: string;
  type: MovementType;
  delta: number;
  previousOnHand: number;
  newOnHand: number;
  previousAvailable: number;
  newAvailable: number;
  performedBy: string;
  reason: AdjustmentReason;
  externalRef: string;
  notes: string;
};

export const stockCountStatuses = [
  ['draft', 'Draft'],
  ['in-progress', 'In progress'],
  ['ready-for-review', 'Ready for review'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled'],
] as const;
export type StockCountStatus = (typeof stockCountStatuses)[number][0];

export type StockCountLine = {
  variantId: string;
  productId: string;
  productName: string;
  size: string;
  sku: string;
  expectedOnHand: number;
  countedOnHand: number | null;
  notes: string;
};

export type StockCount = {
  id: string;
  reference: string;
  locationId: string;
  status: StockCountStatus;
  notes: string;
  createdAt: string;
  completedAt: string | null;
  lines: StockCountLine[];
};

export const outOfStockBehaviors = [
  ['show-disabled', 'Show product with unavailable sizes disabled'],
  ['hide-variants', 'Hide unavailable sizes on product pages'],
  ['hide-products', 'Hide products when all tracked variants are unavailable'],
] as const;
export type OutOfStockBehavior = (typeof outOfStockBehaviors)[number][0];

export type InventorySettings = {
  defaultTracking: boolean;
  defaultLowStockThreshold: number;
  defaultReorderQuantity: number;
  defaultLocationId: string;
  outOfStockBehavior: OutOfStockBehavior;
  unverifiedBehavior: 'allow-preview' | 'require-initialization';
  showIncoming: boolean;
  showUnavailable: boolean;
};

export type InventoryState = {
  revision: number;
  sequence: number;
  locations: InventoryLocation[];
  balances: InventoryBalance[];
  configs: VariantInventoryConfig[];
  movements: InventoryMovement[];
  counts: StockCount[];
  settings: InventorySettings;
  processedKeys: string[];
};

export type StockStatus = 'in-stock' | 'low-stock' | 'out-of-stock' | 'untracked' | 'unverified';

export const stockStatusLabels: Record<StockStatus, string> = {
  'in-stock': 'In stock',
  'low-stock': 'Low stock',
  'out-of-stock': 'Out of stock',
  untracked: 'Untracked',
  unverified: 'Unverified',
};

export const DEFAULT_LOCATION_ID = 'dev-main';

export function initialInventory(catalogue?: Catalogue): InventoryState {
  const defaultLocation: InventoryLocation = {
    id: DEFAULT_LOCATION_ID,
    name: 'Development stockroom',
    code: 'DEV-MAIN',
    type: 'warehouse',
    region: '',
    district: '',
    street: 'Local development workspace (unverified address)',
    contact: '',
    active: true,
    isDefault: true,
    notes:
      'Default development location. Replace with a verified business location before production.',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: null,
  };
  const balances: InventoryBalance[] = [];
  const configs: VariantInventoryConfig[] = [];
  if (catalogue) {
    for (const product of catalogue.products) {
      for (const variant of product.variants) {
        if (variant.tracked && variant.quantity !== null) {
          configs.push({
            variantId: variant.id,
            tracked: true,
            lowStockThreshold: variant.threshold,
            reorderQuantity: 10,
            policy: 'deny',
            primaryLocationId: DEFAULT_LOCATION_ID,
          });
          balances.push({
            variantId: variant.id,
            locationId: DEFAULT_LOCATION_ID,
            onHand: variant.quantity,
            reserved: 0,
            unavailable: 0,
            incoming: 0,
            updatedAt: product.updatedAt,
          });
        }
      }
    }
  }
  return {
    revision: 0,
    sequence: 1000,
    locations: [defaultLocation],
    balances,
    configs,
    movements: [],
    counts: [],
    settings: {
      defaultTracking: false,
      defaultLowStockThreshold: 4,
      defaultReorderQuantity: 10,
      defaultLocationId: DEFAULT_LOCATION_ID,
      outOfStockBehavior: 'show-disabled',
      unverifiedBehavior: 'allow-preview',
      showIncoming: true,
      showUnavailable: true,
    },
    processedKeys: [],
  };
}

/** Centralized quantity calculation: available = onHand - reserved - unavailable (never negative). Incoming is excluded. */
export function availableUnits(
  balance: Pick<InventoryBalance, 'onHand' | 'reserved' | 'unavailable'>,
): number {
  return Math.max(0, balance.onHand - balance.reserved - balance.unavailable);
}

export function variantConfig(state: InventoryState, variant: Variant): VariantInventoryConfig {
  const existing = state.configs.find(row => row.variantId === variant.id);
  if (existing) return existing;
  return {
    variantId: variant.id,
    tracked: variant.tracked && variant.quantity !== null,
    lowStockThreshold: variant.tracked ? variant.threshold : null,
    reorderQuantity: state.settings.defaultReorderQuantity,
    policy: 'deny',
    primaryLocationId: state.settings.defaultLocationId,
  };
}

export function balanceAt(
  state: InventoryState,
  variantId: string,
  locationId: string,
): InventoryBalance {
  return (
    state.balances.find(row => row.variantId === variantId && row.locationId === locationId) ?? {
      variantId,
      locationId,
      onHand: 0,
      reserved: 0,
      unavailable: 0,
      incoming: 0,
      updatedAt: null,
    }
  );
}

export type VariantInventoryRow = {
  product: ManagedProduct;
  variant: Variant;
  leagueId: string;
  config: VariantInventoryConfig;
  verified: boolean;
  tracked: boolean;
  onHand: number;
  reserved: number;
  unavailable: number;
  available: number;
  incoming: number;
  threshold: number | null;
  reorderQuantity: number;
  status: StockStatus;
  locationBreakdown: {
    location: InventoryLocation;
    balance: InventoryBalance;
    available: number;
  }[];
  costValue: number | null;
};

export function deriveStockStatus(
  tracked: boolean,
  verified: boolean,
  available: number,
  threshold: number | null,
): StockStatus {
  if (!tracked) return verified ? 'untracked' : 'unverified';
  if (!verified) return 'unverified';
  if (available <= 0) return 'out-of-stock';
  if (threshold !== null && available <= threshold) return 'low-stock';
  return 'in-stock';
}

export function variantInventoryRow(
  catalogue: Catalogue,
  state: InventoryState,
  product: ManagedProduct,
  variant: Variant,
  locationId?: string,
): VariantInventoryRow {
  const config = variantConfig(state, variant);
  const hasRecordedBalance = state.balances.some(row => row.variantId === variant.id);
  const verified = hasRecordedBalance || (variant.tracked && variant.quantity !== null);
  const tracked = config.tracked;

  const targetLocations = locationId
    ? state.locations.filter(loc => loc.id === locationId)
    : state.locations;

  const locationBreakdown = targetLocations.map(location => {
    const balance = balanceAt(state, variant.id, location.id);
    return { location, balance, available: availableUnits(balance) };
  });

  let onHand = 0;
  let reserved = 0;
  let unavailable = 0;
  let available = 0;
  let incoming = 0;

  if (hasRecordedBalance) {
    for (const item of locationBreakdown) {
      onHand += item.balance.onHand;
      reserved += item.balance.reserved;
      unavailable += item.balance.unavailable;
      available += item.available;
      incoming += item.balance.incoming;
    }
  } else if (
    variant.tracked &&
    variant.quantity !== null &&
    (!locationId || locationId === state.settings.defaultLocationId)
  ) {
    onHand = variant.quantity;
    available = variant.quantity;
  }

  const threshold = config.lowStockThreshold;
  const status = deriveStockStatus(tracked, verified, available, threshold);
  const costValue = product.cost !== null && tracked && verified ? product.cost * onHand : null;

  return {
    product,
    variant,
    leagueId: productLeague(product, catalogue),
    config,
    verified,
    tracked,
    onHand,
    reserved,
    unavailable,
    available,
    incoming,
    threshold,
    reorderQuantity: config.reorderQuantity,
    status,
    locationBreakdown,
    costValue,
  };
}

export function listVariantInventory(
  catalogue: Catalogue,
  state: InventoryState,
  locationId?: string,
): VariantInventoryRow[] {
  const rows: VariantInventoryRow[] = [];
  for (const product of catalogue.products) {
    for (const variant of product.variants) {
      rows.push(variantInventoryRow(catalogue, state, product, variant, locationId));
    }
  }
  return rows;
}

export type InventorySummary = {
  activeProducts: number;
  totalVariants: number;
  trackedVariants: number;
  totalOnHand: number;
  availableUnits: number;
  reservedUnits: number;
  unavailableUnits: number;
  incomingUnits: number;
  inStockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  untrackedCount: number;
  unverifiedCount: number;
  missingThresholdCount: number;
  costValue: number;
  valuedVariants: number;
  costComplete: boolean;
  hasVerifiedStock: boolean;
};

export function summarizeInventory(
  catalogue: Catalogue,
  state: InventoryState,
  locationId?: string,
): InventorySummary {
  const rows = listVariantInventory(catalogue, state, locationId);
  const activeProducts = catalogue.products.filter(p => p.status === 'active').length;
  let trackedVariants = 0;
  let totalOnHand = 0;
  let availableTotal = 0;
  let reservedUnits = 0;
  let unavailableUnits = 0;
  let incomingUnits = 0;
  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let untrackedCount = 0;
  let unverifiedCount = 0;
  let missingThresholdCount = 0;
  let costValue = 0;
  let valuedVariants = 0;
  let needsCostCount = 0;

  for (const row of rows) {
    if (row.tracked && row.verified) {
      trackedVariants += 1;
      totalOnHand += row.onHand;
      availableTotal += row.available;
      reservedUnits += row.reserved;
      unavailableUnits += row.unavailable;
      incomingUnits += row.incoming;
      if (row.threshold === null) missingThresholdCount += 1;
      if (row.onHand > 0) {
        needsCostCount += 1;
        if (row.costValue !== null) {
          costValue += row.costValue;
          valuedVariants += 1;
        }
      }
    }
    if (row.status === 'in-stock') inStockCount += 1;
    else if (row.status === 'low-stock') lowStockCount += 1;
    else if (row.status === 'out-of-stock') outOfStockCount += 1;
    else if (row.status === 'untracked') untrackedCount += 1;
    else unverifiedCount += 1;
  }

  return {
    activeProducts,
    totalVariants: rows.length,
    trackedVariants,
    totalOnHand,
    availableUnits: availableTotal,
    reservedUnits,
    unavailableUnits,
    incomingUnits,
    inStockCount,
    lowStockCount,
    outOfStockCount,
    untrackedCount,
    unverifiedCount,
    missingThresholdCount,
    costValue,
    valuedVariants,
    costComplete: needsCostCount > 0 && valuedVariants === needsCostCount,
    hasVerifiedStock: trackedVariants > 0,
  };
}
