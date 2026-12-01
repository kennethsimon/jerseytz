export const DEFAULT_LOCATION_ID = 'loc-dar-main' as const;

export type OutOfStockBehavior = 'show-disabled' | 'hide-variants' | 'hide-products';
export type UnverifiedStockBehavior = 'show-unverified' | 'require-initialization';
export type VariantStockPolicy = 'deny' | 'allow-backorder';
