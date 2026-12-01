export const orderLimit = 10 as const;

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
