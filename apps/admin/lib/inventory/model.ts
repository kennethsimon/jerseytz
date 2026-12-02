import type { InventoryState as PreviewInventoryState } from '@jerseytz/dev-persistence/inventory/model';
export * from '@jerseytz/dev-persistence/inventory/model';

export type IncomingTransfer = {
  id: string;
  reference: string;
  sourceLocationId: string;
  destinationLocationId: string;
  status: string;
  items: { variantId: string; dispatchedQty: number; receivedQty: number }[];
};

export type InventoryState = PreviewInventoryState & { transfers?: IncomingTransfer[] };
