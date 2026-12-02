export const orderLimit = 10 as const;

export type InventoryStockStatus =
  'in-stock' | 'low-stock' | 'out-of-stock' | 'unverified' | 'untracked';

export type InventoryAdjustmentOperation =
  'receive' | 'remove' | 'set' | 'correct' | 'damage' | 'restore' | 'opening_balance';

export type InventoryTransferLifecycleStatus =
  'draft' | 'ready' | 'in_transit' | 'partially_received' | 'received' | 'cancelled';

export type InventoryReservationStatus = 'active' | 'released' | 'expired' | 'consumed';

export function computeAvailableStock(onHand: number, reserved: number, unavailable = 0): number {
  return Math.max(0, onHand - reserved - unavailable);
}

export function clampPurchaseQuantity(
  requested: number,
  availableInventory: number | null | undefined,
  maxPerOrder: number = orderLimit,
): number {
  const ceiling = Math.max(
    0,
    Math.min(
      maxPerOrder,
      availableInventory === null || availableInventory === undefined
        ? maxPerOrder
        : availableInventory,
    ),
  );
  if (ceiling === 0) return 0;
  if (!Number.isSafeInteger(requested) || requested < 1) return 1;
  return Math.min(requested, ceiling);
}

/**
 * Low-stock threshold precedence:
 * 1. Location-specific override (`locationOverride`)
 * 2. Product variant threshold (`variantThreshold`)
 * 3. Store default threshold (`storeDefault`)
 */
export function resolveEffectiveLowStockThreshold(
  storeDefault: number,
  variantThreshold?: number | null,
  locationOverride?: number | null,
): number {
  if (locationOverride !== undefined && locationOverride !== null && locationOverride >= 0) {
    return locationOverride;
  }
  if (variantThreshold !== undefined && variantThreshold !== null && variantThreshold >= 0) {
    return variantThreshold;
  }
  return Math.max(0, storeDefault);
}

export function deriveInventoryStockStatus(input: {
  tracked: boolean;
  hasVerifiedBalance: boolean;
  available: number;
  effectiveThreshold: number;
}): InventoryStockStatus {
  if (!input.tracked) return 'untracked';
  if (!input.hasVerifiedBalance) return 'unverified';
  if (input.available <= 0) return 'out-of-stock';
  if (input.available <= input.effectiveThreshold) return 'low-stock';
  return 'in-stock';
}

export function validateInventoryBalanceInvariants(balance: {
  onHand: number;
  reserved: number;
  unavailable: number;
  incoming: number;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  for (const [key, value] of Object.entries(balance)) {
    if (!Number.isSafeInteger(value) || value < 0) {
      errors.push(`Balance field "${key}" must be a non-negative integer (received ${value}).`);
    }
  }
  if (balance.reserved + balance.unavailable > balance.onHand) {
    errors.push(
      `Reserved (${balance.reserved}) + unavailable (${balance.unavailable}) cannot exceed on-hand (${balance.onHand}).`,
    );
  }
  return { valid: errors.length === 0, errors };
}

export function computeAdjustmentOutcome(
  current: {
    onHand: number;
    reserved: number;
    unavailable: number;
    incoming: number;
  },
  operation: InventoryAdjustmentOperation,
  quantity: number,
):
  | {
      ok: true;
      next: { onHand: number; reserved: number; unavailable: number; incoming: number };
      deltaOnHand: number;
      previousAvailable: number;
      newAvailable: number;
    }
  | {
      ok: false;
      code:
        | 'INVALID_QUANTITY'
        | 'INSUFFICIENT_AVAILABLE_STOCK'
        | 'RESERVED_STOCK_PROTECTED'
        | 'INSUFFICIENT_UNAVAILABLE_STOCK';
      message: string;
    } {
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      message: 'Adjustment quantity must be a non-negative integer.',
    };
  }
  if (
    (operation === 'receive' ||
      operation === 'remove' ||
      operation === 'damage' ||
      operation === 'restore') &&
    quantity <= 0
  ) {
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      message: `Operation "${operation}" requires a strictly positive quantity.`,
    };
  }

  const previousAvailable = computeAvailableStock(
    current.onHand,
    current.reserved,
    current.unavailable,
  );
  let nextOnHand = current.onHand;
  let nextUnavailable = current.unavailable;

  switch (operation) {
    case 'receive':
      nextOnHand = current.onHand + quantity;
      break;
    case 'opening_balance':
      if (quantity < current.reserved + current.unavailable) {
        return {
          ok: false,
          code: 'RESERVED_STOCK_PROTECTED',
          message: `Opening balance (${quantity}) cannot be lower than reserved (${current.reserved}) + unavailable (${current.unavailable}).`,
        };
      }
      nextOnHand = quantity;
      break;
    case 'remove': {
      if (
        quantity > current.onHand - current.unavailable &&
        quantity <= current.onHand &&
        current.reserved > 0
      ) {
        if (current.onHand - quantity < current.reserved + current.unavailable) {
          return {
            ok: false,
            code: 'RESERVED_STOCK_PROTECTED',
            message: `Cannot remove ${quantity} units while ${current.reserved} units are actively reserved (available: ${previousAvailable}).`,
          };
        }
      }
      if (quantity > previousAvailable) {
        return {
          ok: false,
          code:
            current.reserved > 0 && quantity <= current.onHand - current.unavailable
              ? 'RESERVED_STOCK_PROTECTED'
              : 'INSUFFICIENT_AVAILABLE_STOCK',
          message: `Cannot remove ${quantity} units; only ${previousAvailable} available units exist.`,
        };
      }
      nextOnHand = current.onHand - quantity;
      break;
    }
    case 'set':
    case 'correct': {
      if (quantity < current.reserved + current.unavailable) {
        return {
          ok: false,
          code: 'RESERVED_STOCK_PROTECTED',
          message: `Cannot set on-hand to ${quantity} while ${current.reserved} reserved and ${current.unavailable} unavailable units exist.`,
        };
      }
      nextOnHand = quantity;
      break;
    }
    case 'damage': {
      if (quantity > previousAvailable) {
        return {
          ok: false,
          code: 'INSUFFICIENT_AVAILABLE_STOCK',
          message: `Cannot classify ${quantity} units as damaged; only ${previousAvailable} unreserved sellable units are available.`,
        };
      }
      nextUnavailable = current.unavailable + quantity;
      break;
    }
    case 'restore': {
      if (quantity > current.unavailable) {
        return {
          ok: false,
          code: 'INSUFFICIENT_UNAVAILABLE_STOCK',
          message: `Cannot restore ${quantity} units; only ${current.unavailable} unavailable units are recorded.`,
        };
      }
      nextUnavailable = current.unavailable - quantity;
      break;
    }
  }

  const next = {
    onHand: nextOnHand,
    reserved: current.reserved,
    unavailable: nextUnavailable,
    incoming: current.incoming,
  };
  const invCheck = validateInventoryBalanceInvariants(next);
  if (!invCheck.valid) {
    return {
      ok: false,
      code: 'INSUFFICIENT_AVAILABLE_STOCK',
      message: invCheck.errors.join(' '),
    };
  }

  return {
    ok: true,
    next,
    deltaOnHand: next.onHand - current.onHand,
    previousAvailable,
    newAvailable: computeAvailableStock(next.onHand, next.reserved, next.unavailable),
  };
}

export function validateTransferTransition(
  fromStatus: InventoryTransferLifecycleStatus,
  action: 'dispatch' | 'receive' | 'cancel',
): { allowed: boolean; reason?: string } {
  if (action === 'dispatch') {
    if (fromStatus === 'draft' || fromStatus === 'ready') return { allowed: true };
    return {
      allowed: false,
      reason: `Cannot dispatch a transfer in "${fromStatus}" status.`,
    };
  }
  if (action === 'receive') {
    if (fromStatus === 'in_transit' || fromStatus === 'partially_received') {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: `Cannot receive stock for a transfer in "${fromStatus}" status.`,
    };
  }
  if (fromStatus === 'draft' || fromStatus === 'ready') {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: `Cannot cancel a transfer in "${fromStatus}" status once stock has been dispatched.`,
  };
}

export interface StockCountConflict {
  variantId: string;
  sku: string;
  snapshotExpectedOnHand: number;
  currentOnHand: number;
  countedOnHand: number;
  snapshotVersion: number;
  currentVersion: number;
}

export function detectStockCountConflicts(
  lines: ReadonlyArray<{
    variantId: string;
    sku: string;
    expectedOnHand: number;
    countedOnHand: number | null;
    snapshotVersion: number;
  }>,
  liveBalances: ReadonlyMap<string, { onHand: number; version: number }>,
): StockCountConflict[] {
  const conflicts: StockCountConflict[] = [];
  for (const line of lines) {
    if (line.countedOnHand === null) continue;
    const live = liveBalances.get(line.variantId) ?? { onHand: 0, version: 0 };
    if (live.version !== line.snapshotVersion || live.onHand !== line.expectedOnHand) {
      conflicts.push({
        variantId: line.variantId,
        sku: line.sku,
        snapshotExpectedOnHand: line.expectedOnHand,
        currentOnHand: live.onHand,
        countedOnHand: line.countedOnHand,
        snapshotVersion: line.snapshotVersion,
        currentVersion: live.version,
      });
    }
  }
  return conflicts;
}

export function validateReservationTransition(
  fromStatus: InventoryReservationStatus,
  toStatus: Exclude<InventoryReservationStatus, 'active'>,
): { allowed: boolean; idempotentNoop: boolean; reason?: string } {
  if (fromStatus === 'active') {
    return { allowed: true, idempotentNoop: false };
  }
  if (fromStatus === toStatus) {
    return { allowed: true, idempotentNoop: true };
  }
  if (
    (fromStatus === 'released' && toStatus === 'expired') ||
    (fromStatus === 'expired' && toStatus === 'released')
  ) {
    return { allowed: true, idempotentNoop: true };
  }
  return {
    allowed: false,
    idempotentNoop: false,
    reason: `Cannot transition reservation from "${fromStatus}" to "${toStatus}".`,
  };
}
