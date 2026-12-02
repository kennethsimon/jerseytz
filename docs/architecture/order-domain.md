# Order domain

```mermaid
erDiagram
  Customer o|--o{ ShoppingCart : owns
  Customer ||--o{ CustomerWishlistItem : saves
  Product ||--o{ CustomerWishlistItem : saved
  ShoppingCart ||--o{ ShoppingCartItem : contains
  ProductVariant ||--o{ ShoppingCartItem : identifies
  ShoppingCart ||--o{ CommerceCheckout : quotes
  CommerceCheckout ||--o| CommerceOrder : converts
  ShoppingCart ||--o| CommerceDraftOrder : holds
  InventoryLocation ||--o{ CommerceOrder : supplies
  CommerceOrder ||--|{ CommerceOrderItem : snapshots
  InventoryReservation ||--o| CommerceOrderItem : protects
  CommerceOrder ||--o{ CommerceOrderEvent : records
  CommerceOrder ||--o{ CommerceShipment : creates
  CommerceShipment o|--o{ CommerceOrderItem : contains
  CommerceOrderItem ||--o| JerseyPrintingJob : produces
  CommerceOrderItem ||--o| CommerceReturn : returns
```

Orders snapshot contact and destination, TZS totals, items, SKU, size, edition, printing and image. Contact and delivery addresses are available only in authorized staff views. The customer projection includes actual events and shipment tracking.

Manual draft ownership is currently per staff member. The API supports new and edited drafts, archival and conversion. Conversion uses the checkout transaction and therefore has the same eligibility, quote and stock rules. An order with a linked customer can be viewed by that customer through the account portal. Guest checkout tracking uses the originating cart cookie.
