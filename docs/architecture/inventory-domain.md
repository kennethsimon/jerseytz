# Inventory domain

```mermaid
erDiagram
    ProductVariant ||--o{ InventoryBalance : has
    InventoryLocation ||--o{ InventoryBalance : holds
    ProductVariant ||--o{ InventoryMovement : records
    InventoryLocation ||--o{ InventoryMovement : records
    InventoryLocation ||--o{ InventoryAdjustment : posts
    InventoryAdjustment ||--|{ InventoryAdjustmentItem : contains
    ProductVariant ||--o{ InventoryAdjustmentItem : adjusts
    InventoryLocation ||--o{ InventoryTransfer : dispatches
    InventoryLocation ||--o{ InventoryTransfer : receives
    InventoryTransfer ||--|{ InventoryTransferItem : contains
    ProductVariant ||--o{ InventoryTransferItem : transfers
    InventoryLocation ||--o{ StockCount : schedules
    StockCount ||--|{ StockCountItem : contains
    ProductVariant ||--o{ StockCountItem : counts
    InventoryReservation ||--|{ InventoryReservationItem : holds
    ProductVariant ||--o{ InventoryReservationItem : reserves
    InventoryLocation ||--o{ InventoryReservationItem : allocates
```

The Inventory module owns quantities and inventory movements. A balance is unique per variant and location. On hand is physical stock at a location. Reserved stock and unavailable stock are subsets of on hand. Available equals on hand minus reserved and unavailable. Incoming is tracked separately until receipt. Verified balances at active fulfillment locations determine customer availability. Customer availability is capped at the current order limit.

Stock adjustments receive, remove, set, correct, mark damaged, restore or initialize stock. Operations post directly to the ledger. Location codes are tied to staff scope. Inventory reads, metrics and mutations enforce staff permissions and location scope. Location administration requires `inventory.approve_adjustment`.

A transfer starts in draft. Dispatch removes available stock at the source and records incoming at the destination. Partial or total receipts move incoming to on hand. Cancellation is supported before receipt and restores dispatched quantities when applicable. Stock counts capture expected on hand and balance version. Staff can save progress and submit every line for completion. The service rejects completion if a balance changed since capture.

The `InventoryStorePolicy` singleton holds policy settings. The live admin supports location updates, transfers, count workflow, adjustments, supported policy fields and variant configuration. The inventory CSV import still needs a live workflow.
