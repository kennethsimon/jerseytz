# 09 — Production Backend Architecture Blueprint (Proposed)

> [!IMPORTANT]
> **Proposed Target Architecture:** Every module, PostgreSQL table, ER diagram, queue worker, and external adapter in this document represents the **Proposed Production Architecture** designed to replace the current local `admin/.catalogue/*.json` repositories while preserving `100%` of JerseyTZ's approved Next.js storefront and administrative UI screens and pure domain rules.

---

## 1. Core Architectural Decisions

| Layer | Technology Choice | Rationale for JerseyTZ |
| --- | --- | --- |
| **Architecture Style** | **Modular Monolith in NestJS (`v11`, Node `22 LTS`, TypeScript `5.9`)** | Enforces strict domain boundaries via NestJS modules while allowing **single-database ACID transactions** across Orders, Inventory Reservations, Discount Redemptions, Personalization Jobs, and Payments—eliminating distributed-saga complexity prior to multi-country scale. |
| **Database & ORM** | **PostgreSQL `16` + Prisma ORM (`v6`)** (+ raw SQL `$queryRaw` for atomic stock conditionals & date-truncated analytics) | Relational integrity, `BIGINT`/`INTEGER` `TZS` accuracy, `JSONB` for CMS section blocks and immutable order snapshots, `tsvector` + `pg_trgm` full-text jersey search, and `SELECT ... FOR UPDATE` row locking during flash sales. |
| **Async Queues & Cache** | **Redis `7` + BullMQ** (`@nestjs/bullmq` + `@nestjs/throttler`) | Powers 15-minute unpaid stock reservation expiry, async mobile-money payment status polling, SMS/Email dispatch, CSV export generation, Next.js `revalidateTag` webhooks, and distributed rate limiting. |
| **Object Storage & CDN** | **Cloudflare R2 + Cloudflare CDN** (`@aws-sdk/client-s3` S3-compatible API) | Zero egress fees to East African edge POPs (Dar es Salaam / Nairobi / Mombasa), presigned direct uploads with server-side magic-byte/Sharp verification, and automatic WebP/AVIF resizing. |
| **Repository Layout** | **`pnpm` Workspace Monorepo** (`apps/storefront`, `apps/admin`, `apps/api`, `packages/contracts`) | Shares `GranularPermission` constants, Zod/DTO schemas, and Tanzania phone/region validators across all three apps with a single `pnpm-lock.yaml`. |
| **API Documentation** | **OpenAPI `3.1` (`@nestjs/swagger`)** | Generates machine-verified client SDK types for `apps/storefront` and `apps/admin`. |

---

## 2. NestJS Module Inventory (18 Cohesive Modules)

| # | NestJS Module | Responsibility | Owned PostgreSQL Tables | Key Domain Events / Jobs |
| :-: | --- | --- | --- | --- |
| 1 | `IamCustomerModule` | Customer sign-up, login, OTP verification, password reset, `HttpOnly` sessions | `customers`, `customer_credentials`, `customer_sessions`, `auth_challenges` | `customer.registered`, `otp.requested` |
| 2 | `IamStaffModule` | Staff login, `Argon2id` passwords, TOTP MFA, invitations, `74`-permission RBAC & location-scope guards | `staff_members`, `staff_sessions`, `staff_invitations`, `roles`, `role_permissions`, `staff_locations` | `staff.invited`, `staff.session_revoked` |
| 3 | `CatalogueModule` | Products, S–2XL variants, editions, collections (manual & rule-based), clubs/national teams, leagues, brands | `products`, `product_variants`, `product_editions`, `collections`, `collection_products`, `teams`, `leagues`, `brands` | `catalogue.published` -> Next.js `revalidateTag('catalogue')` |
| 4 | `MediaModule` | R2 presigned upload, magic-byte + Sharp dimension verification, asset dependency tracking | `media_assets`, `product_media` | `media.uploaded`, `media.deleted` |
| 5 | `InventoryModule` | Multi-location stock balances, reservations, transfers, adjustments, physical stock counts, CSV I/O | `inventory_locations`, `inventory_balances`, `stock_movements`, `stock_count_sessions`, `stock_count_lines` | `stock.low_threshold_crossed`, `reservation.expire_check` |
| 6 | `CartCheckoutModule` | Guest/authenticated carts, wishlist sync (`GuestShoppingMerge`), Tanzania delivery/tax/discount checkout quotes | `carts`, `cart_items`, `wishlists`, `idempotency_keys` | `cart.merged` |
| 7 | `OrdersModule` | Online/manual/draft orders, immutable line & tax snapshots, cancellations, guest order-access tokens | `orders`, `order_items`, `order_timeline_events`, `order_access_tokens` | `order.created`, `order.confirmed`, `order.cancelled` |
| 8 | `PersonalizationModule` | Squad player presets, custom name/number validation, print queue, QC pass/fail & rework loop | `product_squad_players`, `personalization_jobs` | `personalization.qc_failed`, `personalization.completed` |
| 9 | `FulfillmentDeliveryModule` | Delivery zones (`31` TZ regions), deterministic rates, couriers, pick/pack/partial dispatch, packing slips, returns | `delivery_zones`, `delivery_rates`, `courier_providers`, `fulfillments`, `fulfillment_items`, `shipments`, `return_requests`, `return_items` | `shipment.dispatched`, `shipment.delivered`, `return.restocked` |
| 10 | `PaymentsModule` | Tanzania aggregator adapter (Selcom/Snippe/AzamPay), COD, retries, refunds, CSV statement reconciliation, signed webhooks | `payment_transactions`, `payment_webhook_events`, `refunds`, `reconciliation_batches`, `reconciliation_lines` | `payment.confirmed`, `payment.failed`, `refund.completed` |
| 11 | `CustomersSupportModule` | Customer CRM profiles, `+255` addresses, dynamic/custom segments, support tickets & internal/public threads | `customer_addresses`, `customer_segments`, `support_tickets`, `support_messages` | `ticket.created`, `ticket.customer_replied` |
| 12 | `DiscountsModule` | Automatic/code/BXGY/free-delivery rules, stacking engine, atomic per-customer & global redemption caps | `discounts`, `discount_redemptions` | `discount.redeemed` |
| 13 | `MarketingModule` | Campaigns, flash sales (auto start/end), newsletter consent & double opt-in, unsubscribe audit | `marketing_campaigns`, `flash_sales`, `flash_sale_products`, `newsletter_subscribers`, `newsletter_consent_logs` | `flash_sale.started`, `flash_sale.ended` |
| 14 | `StorefrontCmsModule` | Draft/published homepage sections, banners, announcements, menus, custom pages, loop-safe redirects, FAQs, size guides, SEO | `cms_homepage_revisions`, `cms_banners`, `cms_announcements`, `cms_menus`, `cms_pages`, `cms_redirects`, `cms_faqs`, `cms_size_guides`, `cms_seo_overrides` | `cms.published` -> Next.js `revalidateTag('cms-shell')` |
| 15 | `AnalyticsReportsModule` | `Africa/Dar_es_Salaam` SQL aggregations, `27`-metric registry, COGS coverage, custom report builder, formula-safe CSV exports | `saved_reports`, `daily_sales_rollups` *(materialized view)* | Hourly rollup refresh cron |
| 16 | `SettingsModule` | Store general/business/currency/tax/order/checkout/security/feature/maintenance configuration | `store_settings` | `settings.updated` -> `revalidateTag('store-config')` |
| 17 | `NotificationsModule` | Transactional SMS (Beem Africa / NextSMS), Email (Resend / SES), in-app admin operational notifications | `notification_outbox`, `staff_notifications` | BullMQ outbox processor |
| 18 | `AuditHealthModule` | Append-only redacted staff audit log, `/health/live` & `/health/ready` probes, OpenTelemetry structured logs | `audit_logs` | N/A |

---

## 3. Proposed Entity-Relationship Diagrams (Mermaid)

### 3.1 High-Level Domain Architecture Map *(Proposed)*
```mermaid
flowchart TB
    subgraph Clients["Next.js 16 Frontends"]
        SF["Storefront App (apps/storefront)"]
        AD["Admin App (apps/admin)"]
    end
    subgraph API["NestJS Modular Monolith (apps/api)"]
        IAM["IAM (Customer & Staff RBAC)"]
        CAT["Catalogue, Media & CMS"]
        INV["Inventory & Locations"]
        ORD["Checkout, Orders, Print & Fulfillment"]
        PAY["Payments, Webhooks & Refunds"]
        CRM["Customers, Support, Discounts & Marketing"]
        ANA["Analytics, Settings & Audit"]
    end
    subgraph Infra["Managed Backing Services"]
        PG[("PostgreSQL 16 (Primary + Read Replica)")]
        RD[("Redis 7 (BullMQ + Rate Limits)")]
        R2[("Cloudflare R2 + CDN")]
        TZP["TZ Payment Gateway (Selcom / Snippe / AzamPay)"]
        MSG["Resend Email + TZ SMS Gateway + PostHog"]
    end

    SF -->|HTTPS REST /api/v1| API
    AD -->|HTTPS REST /api/v1/admin| API
    TZP -->|Signed HMAC Webhooks| PAY
    API --> PG
    API --> RD
    CAT --> R2
    API --> MSG
```

### 3.2 Staff IAM, RBAC & Audit Schema *(Proposed)*
```mermaid
erDiagram
    STAFF_MEMBERS ||--o{ STAFF_SESSIONS : "has active"
    STAFF_MEMBERS }o--|| ROLES : "assigned"
    ROLES ||--o{ ROLE_PERMISSIONS : "grants"
    STAFF_MEMBERS ||--o{ STAFF_LOCATIONS : "scoped to"
    INVENTORY_LOCATIONS ||--o{ STAFF_LOCATIONS : "bounds"
    STAFF_MEMBERS ||--o{ AUDIT_LOGS : "records"
    STAFF_INVITATIONS }o--|| ROLES : "invites into"

    STAFF_MEMBERS {
        uuid id PK
        citext email UK
        text full_name
        text password_hash
        text totp_secret_enc
        boolean mfa_enabled
        boolean is_owner
        text status "active|suspended|deactivated"
        text location_access_mode "all|selected"
        timestamptz last_login_at
    }
    ROLES {
        uuid id PK
        text slug UK
        text name
        boolean is_system
    }
    ROLE_PERMISSIONS {
        uuid role_id FK
        text permission_key "74 granular keys"
    }
    AUDIT_LOGS {
        uuid id PK
        uuid actor_staff_id FK
        text action
        text entity_type
        text entity_id
        jsonb redacted_diff
        inet ip_address
        timestamptz created_at
    }
```

### 3.3 Catalogue, Taxonomy & Media Schema *(Proposed)*
```mermaid
erDiagram
    BRANDS ||--o{ PRODUCTS : "manufactures"
    LEAGUES ||--o{ TEAMS : "organizes"
    TEAMS ||--o{ PRODUCTS : "kits for"
    PRODUCTS ||--|{ PRODUCT_VARIANTS : "sizes/editions"
    PRODUCTS ||--o{ PRODUCT_MEDIA : "displays"
    MEDIA_ASSETS ||--o{ PRODUCT_MEDIA : "referenced by"
    COLLECTIONS ||--o{ COLLECTION_PRODUCTS : "curates"
    PRODUCTS ||--o{ COLLECTION_PRODUCTS : "belongs to"
    PRODUCTS ||--o{ PRODUCT_SQUAD_PLAYERS : "presets"

    PRODUCTS {
        uuid id PK
        text slug UK
        text title
        text status "draft|active|archived"
        text category "club|national|retro|training"
        uuid team_id FK
        uuid brand_id FK
        integer base_price_tzs
        integer compare_at_price_tzs
        integer cost_price_tzs "nullable COGS"
        boolean personalization_enabled
        integer personalization_fee_tzs
        timestamptz deleted_at
    }
    PRODUCT_VARIANTS {
        uuid id PK
        uuid product_id FK
        text sku UK
        text edition_code "stadium|player"
        text size_code "S|M|L|XL|2XL"
        integer price_override_tzs
        integer cost_price_tzs
        boolean is_active
    }
    MEDIA_ASSETS {
        uuid id PK
        text storage_key UK
        text cdn_url
        text mime_type "image/webp|image/jpeg|image/png"
        integer byte_size
        integer width
        integer height
        text license_status "cleared|reference_only"
    }
```

### 3.4 Multi-Location Inventory & Stock Control Schema *(Proposed)*
```mermaid
erDiagram
    INVENTORY_LOCATIONS ||--o{ INVENTORY_BALANCES : "holds"
    PRODUCT_VARIANTS ||--o{ INVENTORY_BALANCES : "stocked at"
    INVENTORY_BALANCES ||--o{ STOCK_MOVEMENTS : "logged in"
    INVENTORY_LOCATIONS ||--o{ STOCK_COUNT_SESSIONS : "counted at"
    STOCK_COUNT_SESSIONS ||--|{ STOCK_COUNT_LINES : "contains"

    INVENTORY_LOCATIONS {
        uuid id PK
        text code UK
        text name
        text region
        boolean is_fulfillment_origin
        boolean is_pickup_point
        boolean is_active
    }
    INVENTORY_BALANCES {
        uuid id PK
        uuid variant_id FK
        uuid location_id FK
        integer on_hand
        integer reserved
        integer unavailable
        integer low_stock_threshold
        integer version
    }
    STOCK_MOVEMENTS {
        uuid id PK
        uuid variant_id FK
        uuid location_id FK
        text kind "receive|reserve|release|commit_sale|return_restock|transfer_in|transfer_out|adjustment|damage"
        integer delta_on_hand
        integer delta_reserved
        text reason
        text idempotency_key UK
        uuid reference_order_id
        uuid actor_staff_id
        timestamptz created_at
    }
```

### 3.5 Orders, Snapshots, Personalization, Fulfillment & Returns Schema *(Proposed)*
```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : "places"
    ORDERS ||--|{ ORDER_ITEMS : "snapshots"
    ORDER_ITEMS ||--o| PERSONALIZATION_JOBS : "spawns"
    ORDERS ||--o{ FULFILLMENTS : "packed in"
    FULFILLMENTS ||--|{ FULFILLMENT_ITEMS : "ships"
    FULFILLMENTS ||--o| SHIPMENTS : "dispatched via"
    ORDERS ||--o{ RETURN_REQUESTS : "returned via"
    RETURN_REQUESTS ||--|{ RETURN_ITEMS : "inspects"

    ORDERS {
        uuid id PK
        text reference UK "e.g. JTZ-2026-000142"
        uuid customer_id FK "nullable for guest"
        text source "online|manual|draft"
        text status "draft|pending_payment|confirmed|processing|partially_shipped|shipped|delivered|cancelled|returned"
        text payment_status "unpaid|pending|paid|partially_refunded|refunded|failed"
        text fulfillment_status "unfulfilled|partially_fulfilled|fulfilled"
        integer merchandise_subtotal_tzs
        integer personalization_total_tzs
        integer discount_total_tzs
        integer delivery_fee_tzs
        integer tax_total_tzs
        integer grand_total_tzs
        jsonb customer_snapshot
        jsonb shipping_address_snapshot
        jsonb tax_snapshot
        timestamptz reservation_expires_at
        timestamptz created_at
    }
    ORDER_ITEMS {
        uuid id PK
        uuid order_id FK
        uuid product_id FK
        uuid variant_id FK
        uuid location_id FK
        integer quantity
        integer unit_price_tzs
        integer unit_cost_tzs "nullable historical COGS"
        integer personalization_fee_tzs
        integer discount_allocated_tzs
        jsonb item_snapshot "immutable title, sku, size, print"
    }
    PERSONALIZATION_JOBS {
        uuid id PK
        uuid order_item_id FK
        text print_name
        text print_number
        text status "queued|in_progress|qc_passed|qc_failed|rework|cancelled"
        text qc_notes
        uuid assigned_staff_id FK
    }
```

### 3.6 Payments, Webhooks, Refunds & Statement Reconciliation Schema *(Proposed)*
```mermaid
erDiagram
    ORDERS ||--o{ PAYMENT_TRANSACTIONS : "paid via"
    PAYMENT_TRANSACTIONS ||--o{ PAYMENT_WEBHOOK_EVENTS : "updated by"
    PAYMENT_TRANSACTIONS ||--o{ REFUNDS : "refunded against"
    RECONCILIATION_BATCHES ||--|{ RECONCILIATION_LINES : "matches"
    PAYMENT_TRANSACTIONS ||--o{ RECONCILIATION_LINES : "reconciled with"

    PAYMENT_TRANSACTIONS {
        uuid id PK
        uuid order_id FK
        text provider "selcom|snippe|azampay|manual|cod"
        text method "mpesa|mixx|airtel|halopesa|card|cod|bank"
        text provider_reference UK
        text idempotency_key UK
        integer amount_tzs
        text status "initiated|awaiting_auth|paid|failed|expired|cancelled"
        text masked_payer_phone
        timestamptz confirmed_at
    }
    PAYMENT_WEBHOOK_EVENTS {
        uuid id PK
        text provider
        text provider_event_id UK
        uuid transaction_id FK
        boolean signature_valid
        jsonb raw_payload
        timestamptz processed_at
    }
    REFUNDS {
        uuid id PK
        uuid order_id FK
        uuid payment_transaction_id FK
        uuid return_request_id FK
        integer amount_tzs
        text reason
        text status "requested|approved|processing|completed|rejected"
        uuid initiated_by_staff_id FK
        uuid approved_by_staff_id FK
    }
```

### 3.7 Discounts, Marketing, Storefront CMS & Support Schema *(Proposed)*
```mermaid
erDiagram
    DISCOUNTS ||--o{ DISCOUNT_REDEMPTIONS : "tracks"
    ORDERS ||--o{ DISCOUNT_REDEMPTIONS : "applies"
    FLASH_SALES ||--|{ FLASH_SALE_PRODUCTS : "discounts"
    CUSTOMERS ||--o{ SUPPORT_TICKETS : "opens"
    SUPPORT_TICKETS ||--|{ SUPPORT_MESSAGES : "threads"
    CMS_HOMEPAGE_REVISIONS ||--o{ STAFF_MEMBERS : "published by"

    DISCOUNTS {
        uuid id PK
        text code UK "nullable for automatic"
        text kind "percentage|fixed_amount|bxgy|free_delivery"
        integer value_int
        jsonb eligibility_rules
        integer usage_limit_total
        integer usage_limit_per_customer
        integer redemptions_count
        boolean is_active
        timestamptz starts_at
        timestamptz ends_at
    }
    SUPPORT_MESSAGES {
        uuid id PK
        uuid ticket_id FK
        text visibility "public|internal_staff_only"
        text author_type "customer|staff"
        text body
        timestamptz created_at
    }
    CMS_HOMEPAGE_REVISIONS {
        uuid id PK
        integer revision_number UK
        text state "draft|published|archived"
        jsonb sections_payload
        timestamptz published_at
    }
```

---

## 4. PostgreSQL Transaction, Concurrency & Idempotency Strategy

1. **Preventing Overselling During Flash Sales (Atomic Conditional SQL):**
   Inside `OrdersService.createCheckoutOrder()`, wrap order creation, stock reservation, and discount redemption inside `prisma.$transaction(async (tx) => { ... })`:
   - Sort requested `(variant_id, location_id)` pairs lexicographically to **prevent deadlocks**.
   - Execute atomic conditional update per line:
     ```sql
     UPDATE inventory_balances
     SET reserved = reserved + $1, version = version + 1
     WHERE variant_id = $2 AND location_id = $3
       AND (on_hand - reserved - unavailable) >= $1
     RETURNING id, on_hand, reserved;
     ```
   - If updated row count `< 1`, abort transaction immediately with `409 Conflict` (`OUT_OF_STOCK`).
   - Schedule a BullMQ delayed job (`delay: 15 * 60 * 1000`) to release `reserved` stock if `orders.payment_status` is still `pending` after 15 minutes (unless an active mobile-money push is in `verifying` state).
2. **Preventing Duplicate Orders & Payments (`idempotency_keys` Ledger):**
   - Clients send `Idempotency-Key: <uuid>` on `POST /api/v1/checkout/orders`, `POST /api/v1/payments/initiate`, and `POST /api/v1/admin/payments/:id/refunds`.
   - Middleware hashes `(actor_scope, endpoint, idempotency_key)` + request body SHA-256; replays return the stored status/response (`200`/`201`) or `409` if still in flight.
3. **Preventing Over-Redemption of Promo Codes:**
   - Enforce `UPDATE discounts SET redemptions_count = redemptions_count + 1 WHERE id = $1 AND (usage_limit_total IS NULL OR redemptions_count < usage_limit_total)` plus a partial check of `COUNT(*)` in `discount_redemptions` locked per `(discount_id, customer_identifier)`.
4. **Preventing Over-Refunds:**
   - Lock `payment_transactions` row (`SELECT ... FOR UPDATE`), sum non-rejected `refunds.amount_tzs`, and assert `existing_refunded + requested_amount <= payment_transaction.amount_tzs`.

---

## 5. Production Integrations Architecture

1. **Tanzania Payment Gateway Adapter (`PaymentGatewayPort`):**
   - Implement `PaymentGatewayPort` interface (`initiatePushOrRedirect`, `queryStatus`, `verifyWebhook`, `initiateRefund`) with concrete adapters for **Selcom** or **Snippe / AzamPay** (covering M-Pesa, Mixx by Yas, Airtel Money, HaloPesa, and Visa/Mastercard) plus a `SimulatedGatewayAdapter` restricted to `APP_ENV=local|test`.
   - Mobile money STK/USSD push flows are **asynchronous**: `POST /api/v1/payments/initiate` returns `{ state: 'awaiting-authorization', reference }`; completion is driven by **signed provider webhooks** (`POST /api/v1/webhooks/payments/:provider`) backed by a fallback BullMQ status-reconciliation poller at `+30s`, `+90s`, and `+5m`.
2. **Cloudflare R2 Media Pipeline & Licensing Gate:**
   - Admin requests presigned upload URL (`POST /api/v1/admin/media/upload-intent`), uploads file, and calls `POST /api/v1/admin/media/confirm` where NestJS inspects magic bytes (`image/webp`, `image/jpeg`, `image/png`), dimensions (`sharp`), and `license_status`. Production storefront queries filter `license_status = 'cleared'` so unverified dev reference photos can never leak live.
3. **Transactional Notifications (Email + Tanzania SMS):**
   - Transactional outbox pattern (`notification_outbox` table + BullMQ worker) dispatches order confirmations, dispatch tracking links, OTP codes, and staff invitations via **Resend / AWS SES** (email) and **Beem Africa / NextSMS** (`+255` sender ID `JERSEYTZ`), respecting customer marketing consent flags.
4. **PostHog Analytics Boundary:**
   - Keep PostgreSQL as the **sole source of truth** for revenue, taxes, COGS, refunds, and inventory. Use PostHog strictly for product discovery funnels (`product_viewed -> size_selected -> add_to_bag -> checkout_started`), keeping existing PII/query redaction rules from `lib/analytics/posthog.ts`.
