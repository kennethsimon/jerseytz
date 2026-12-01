# 06 — Data Model, Persistence & Domain Integrity Audit

---

## 1. Current Persistence Inventory

### 1.1 File-Backed JSON Repositories (`admin/.catalogue/`)
All administrative and simulated checkout state is stored on the local filesystem inside `admin/.catalogue/` (created with `0700` directory mode and `0600` file mode, atomic temp-file rename, `.lock` mutex retry, and monotonic `revision` integer optimistic locking):

| JSON File | Repository Module | Seed / Fallback Source | Entities Persisted |
| --- | --- | --- | --- |
| `catalogue.json` | `admin/lib/catalogue/repository.ts` | `initialCatalogue()` (`model.ts`) | `ManagedProduct`, `ProductVariant`, `Collection`, `Team`, `League`, `Brand`, `MediaAsset` |
| `media/<key>` | `admin/lib/catalogue/repository.ts` | `public/images/*` | Binary uploaded WebP / PNG / JPEG files |
| `inventory.json` | `admin/lib/inventory/repository.ts` | Derived from `catalogue` | `InventoryLocation`, `StockRecord` (`onHand`, `reserved`, `unavailable`), `StockMovement`, `StockCountSession` |
| `orders.json` | `admin/lib/orders/repository.ts` | `initialOrdersState()` | `Order`, `OrderItem` (with `OrderItemSnapshot`), `PersonalizationJob`, `FulfillmentRecord`, `ReturnRequest` |
| `customers.json` | `admin/lib/customers/repository.ts` | `initialCustomersState()` | `Customer`, `CustomerAddress`, `SupportTicket`, `SupportMessage`, `SavedSegment` |
| `payments.json` | `admin/lib/payments/repository.ts` | `initialPaymentsState()` | `PaymentTransaction`, `RefundRecord`, `ReconciliationBatch`, `PaymentMethodConfig` |
| `delivery.json` | `admin/lib/delivery/repository.ts` | `initialDeliveryState()` | `DeliveryZone`, `DeliveryRate`, `CourierProvider`, `ShipmentRecord`, `DeliverySettings` |
| `discounts.json` | `admin/lib/discounts/repository.ts` | `initialDiscountsState()` | `Discount`, `DiscountRedemption` |
| `marketing.json` | `admin/lib/marketing/repository.ts` | `initialMarketingState()` | `MarketingCampaign`, `FlashSale`, `NewsletterSubscriber`, `UnsubscribeLog` |
| `storefront.json` | `admin/lib/storefront/repository.ts` | `initialStorefrontState()` | `HomepageRevision` (draft/published), `Banner`, `Announcement`, `NavigationConfig`, `ContentPage`, `PageRedirect`, `FaqCategoryRecord`, `SizeChartRecord`, `SeoConfig` |
| `reports.json` | `admin/lib/analytics/repository.ts` | `initialReportsState()` | `SavedCustomReport`, `AnalyticsSettings` |
| `settings.json` | `admin/lib/settings/repository.ts` | `initialSettingsState()` | `StaffMember`, `StaffInvitation`, `RoleDefinition`, `AuditLogEntry`, `StaffSessionRecord`, `General/Business/Tax/Order/Checkout/Security/Integration/Feature/Maintenance` configs |

### 1.2 Browser Storage Keys (`localStorage` & `sessionStorage`)
| Storage Key | Storage Type | Owner File | Stored Payload | PII / Secret Risk |
| --- | --- | --- | --- | --- |
| `jerseytz-wishlist` | `localStorage` | `StorefrontShell.tsx` | Array of product slugs (`string[]`) | None |
| `jerseytz-bag` | `localStorage` | `BagProvider.tsx` | Bag line items (`productId`, `variantId`, `size`, `quantity`, `printing`) | Low (print name only on shared device) |
| `jerseytz-promo-code` | `localStorage` | `BagProvider.tsx` | Active promo code string | None |
| `jerseytz:checkout-location` | `sessionStorage` | `useCheckoutDraft.ts` | `{ region, district, ward }` only (name/phone/email/street deliberately excluded!) | None |
| `jerseytz-recent-searches` | `localStorage` | `components/search/recent.ts` | Recent search strings (max 6) | Low |
| `jerseytz-admin-sidebar-collapsed-v1` | `localStorage` | `AdminShell.tsx` | `'1'` or `'0'` UI preference | None |

---

## 2. Duplicated Domain Models & Cross-App Sync Audit

1. **Cross-App Propagation Stops Outside `development` (P0):**
   - `readStoreCatalogue()` (`lib/local-catalogue.ts:12`), `readPublicStorefrontCms()` (`lib/local-cms.ts:46`), and `readLocalCheckoutConfiguration()` (`lib/checkout/local-config.ts`) all check `if (process.env.NODE_ENV !== 'development') return undefined` (or static seed defaults).
   - **Verified Consequence:** In local dev, publishing a product, changing stock, editing a banner, or toggling maintenance mode in `:3001` updates `:3000` on next request (`await connection()`). In a production build (`next start`), `:3000` is frozen on `lib/catalogue.ts` static fixtures.
2. **Three Overlapping Product Representations (P2):**
   - `lib/catalogue.ts` (`Product` — storefront read model), `admin/lib/catalogue/model.ts` (`ManagedProduct` — admin write model), and `admin/lib/commerce.ts` (legacy dashboard fixture types). Meanwhile `formatPrice` / `formatTzs` is implemented independently in `lib/catalogue.ts` and `admin/lib/format.ts`. Consolidate shared DTOs and TZS formatting into `packages/contracts`.

---

## 3. Financial, Pricing, Tax & Inventory Integrity Review

- **Currency Representation:** All monetary values across catalogue, bag, discounts, orders, payments, refunds, taxes, and analytics are **integer Tanzanian Shillings (`TZS`)** (`Number.isSafeInteger`, `Math.round` / `Math.floor` on percentage allocations). Zero floating-point cent drift exists.
- **BXGY & Stacking Accuracy:** `evaluateBasketDiscounts()` (`admin/lib/discounts/model.ts`) allocates line discounts deterministically without discounting personalization fees unless configured, isolates free/discounted units on Buy-X-Get-Y rules, and enforces `exclusivity` (`exclusive` vs `combinable`).
- **Historical Order & COGS Immutability:** `OrderItem.snapshot` freezes `productTitle`, `sku`, `size`, `unitPrice`, `unitCost` (from `variant.costPrice ?? product.costPrice ?? null`), and `personalizationFee` at order creation time. Subsequent catalogue price or cost edits never corrupt historical orders or gross-margin reports. When `unitCost === null` on legacy lines, `analytics/engine.ts` surfaces `cogsCoverage: 'partial' | 'unavailable'` rather than fabricating `100%` margin.
- **Tax Calculation:** `calculateConfiguredTax()` (`admin/lib/settings/model.ts`) supports both VAT-inclusive (`18%` Tanzania standard) and VAT-exclusive modes across configurable taxable bases (merchandise, personalization, delivery) and persists an immutable `OrderTaxSnapshot` on each order.
- **Concurrency Limitation of File Locks:** Advisory `.lock` files serialize single-Node-process mutations locally (`50` retries x `15ms`), but multi-file workflows (e.g., `simulate/route.ts` mutating `orders.json` + `inventory.json`, then separately mutating `payments.json` and `discounts.json`) are **not atomic across crashes**. PostgreSQL `BEGIN ... COMMIT` transactions with `SELECT ... FOR UPDATE` row locks are mandatory in production.

---

## 4. Verified Domain State Transition Machines

The following state transitions are enforced in `admin/lib/{orders,payments,delivery}/operations.ts` and must be preserved in NestJS domain services:

```mermaid
stateDiagram-v2
    direction LR
    [*] --> draft: Save draft
    [*] --> pending_payment: Online / Manual order
    draft --> pending_payment: Convert draft
    pending_payment --> confirmed: Payment confirmed / COD verified
    pending_payment --> cancelled: Customer / Admin cancel (release stock)
    confirmed --> processing: Personalization or Pick started
    confirmed --> cancelled: Cancel unfulfilled (release stock + flag refund)
    processing --> partially_shipped: Partial shipment dispatched
    processing --> shipped: All items dispatched
    partially_shipped --> shipped: Remaining items dispatched
    shipped --> delivered: Courier POD / Delivered
    delivered --> returned: Full return completed
```

```mermaid
stateDiagram-v2
    direction LR
    state "Payment Lifecycle" as Pay {
        [*] --> pending
        pending --> authorized: Provider prompt sent
        pending --> paid: Instant confirm
        authorized --> paid: Webhook / Verify success
        pending --> failed: Declined / Timeout
        authorized --> failed: Expired / Cancelled
        paid --> partially_refunded: Partial refund completed
        paid --> refunded: Full refund completed
        partially_refunded --> refunded: Remaining balance refunded
    }
    state "Personalization Job" as Print {
        [*] --> queued
        queued --> in_progress: Start press
        in_progress --> qc_passed: QC approved
        in_progress --> qc_failed: Defect detected
        qc_failed --> rework: Re-queue shirt
        rework --> in_progress: Reprint started
        queued --> cancelled: Order cancelled
    }
```

---

## 5. Mock-to-Real Replacement Matrix

| Current Local Mechanism | Consumer App(s) | Production Replacement in NestJS + Cloud Stack |
| --- | --- | --- |
| `admin/.catalogue/*.json` + `.lock` files | Storefront (dev) & Admin | PostgreSQL 16 + Prisma ORM + interactive ACID transactions |
| `admin/.catalogue/media/*` + `/catalogue-media/[key]` | Storefront & Admin | Cloudflare R2 bucket + presigned PUT uploads + custom CDN domain (`media.jerseytz.co.tz`) |
| `AuthenticationService = undefined` / `AccountService = undefined` | Storefront | NestJS `AuthModule` + `CustomerAccountModule` (`HttpOnly` session cookie + OTP via SMS/Email) |
| `requireAdminPreview` + `jerseytz_dev_staff_id` cookie | Admin | NestJS `StaffAuthModule` (`Argon2id` + TOTP MFA + `HttpOnly` session + `@RequirePermissions` guard) |
| `POST /api/checkout/simulate` | Storefront | NestJS `CheckoutModule` + `PaymentsModule` (Selcom / Snippe / AzamPay adapter + signed webhooks) |
| `jerseytz-bag` & `jerseytz-wishlist` (`localStorage`) | Storefront | Guest `localStorage` merged into PostgreSQL `carts` & `wishlists` upon customer sign-in (`POST /api/v1/account/merge-guest`) |
