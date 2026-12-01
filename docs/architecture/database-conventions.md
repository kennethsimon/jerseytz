# Database, Monetary & Transaction Conventions

## 1. PostgreSQL & Prisma Configuration

- **Engine:** PostgreSQL `16` (`postgres:16.8-alpine` locally via Docker Compose; managed PostgreSQL 16 in production).
- **ORM:** Prisma `6.19.3` (`apps/api/prisma/schema.prisma`), managed as a single `PrismaService` instance per NestJS process (`@Global() DatabaseModule`).
- **Connection Pooling:** `appendPoolParameters()` (`src/config/database.config.ts`) appends bounded `connection_limit` (`DATABASE_POOL_MAX`, default `10`) and `connect_timeout` (`DATABASE_CONNECT_TIMEOUT_SECONDS`, default `5s`). Production multi-replica deployments should front PostgreSQL with PgBouncer (transaction mode) or managed RDS Proxy / Neon pooling alongside TLS (`sslmode=require`).
- **Lifecycle:** Connects during `onModuleInit()` and disconnects cleanly via `$disconnect()` during `onApplicationShutdown()`.

---

## 2. Incremental Schema Rollout Strategy

Phase 12.1 intentionally defines **only** the `system_metadata` infrastructure table (`20261201093000_init_system_metadata`). Business domain tables are introduced strictly alongside their tested NestJS modules:

- **Phase 12.2 (IAM & Security):** `customers`, `customer_credentials`, `customer_sessions`, `auth_challenges`, `staff_members`, `staff_sessions`, `staff_invitations`, `roles`, `role_permissions`, `staff_locations`, `audit_logs`.
- **Phase 12.3 (Catalogue, Media & Inventory):** `brands`, `leagues`, `teams`, `products`, `product_variants`, `product_editions`, `product_squad_players`, `collections`, `collection_products`, `media_assets`, `product_media`, `inventory_locations`, `inventory_balances`, `stock_movements`, `stock_count_sessions`, `stock_count_lines`.
- **Phase 12.4 (Cart, Orders, Print & Fulfillment):** `carts`, `cart_items`, `wishlists`, `idempotency_keys`, `orders`, `order_items`, `order_timeline_events`, `order_access_tokens`, `personalization_jobs`, `delivery_zones`, `delivery_rates`, `courier_providers`, `fulfillments`, `fulfillment_items`, `shipments`, `return_requests`, `return_items`.
- **Phase 12.5 (Payments & Refunds):** `payment_transactions`, `payment_webhook_events`, `refunds`, `reconciliation_batches`, `reconciliation_lines`.
- **Phases 12.6–12.8 (Discounts, CMS, Support, Analytics, Settings):** `discounts`, `discount_redemptions`, `marketing_campaigns`, `flash_sales`, `newsletter_subscribers`, `cms_*`, `support_tickets`, `support_messages`, `notification_outbox`, `saved_reports`, `store_settings`.

---

## 3. Core Modeling Standards

### 3.1 Identifiers

- **Internal Primary Keys:** PostgreSQL `UUID` (`@id @default(uuid()) @db.Uuid`).
- **Customer-Facing References:** Separate human-readable unique columns (e.g. `orders.reference = 'JTZ-2026-000142'`). Public references **never** serve as sole authorization tokens; guest order lookup requires verified contact proof or a signed `HttpOnly` order-access cookie.

### 3.2 Timestamps & Timezones

- **Storage:** Always store in **UTC** using `TIMESTAMPTZ(6)` (`@db.Timestamptz(6)`).
- **Wire Format:** Always serialize API timestamps as ISO-8601 UTC strings (`2026-12-01T10:06:19.893Z`).
- **Business Reporting:** Perform daily/monthly calendar bucketing in **`Africa/Dar_es_Salaam` (`EAT`, `UTC+03:00`)**.

### 3.3 Monetary Representation (`TZS`)

- **Unit:** Whole integer Tanzanian Shillings (`TZS`), matching `@jerseytz/domain` (`MoneyTzs`).
- **Database Storage Type:**
  - Line/unit prices, fees, and standard order totals: PostgreSQL `INTEGER` (`0` to `2,147,483,647` TZS ≈ `2.14B` TZS) with `CHECK (amount >= 0)` constraints.
  - Cumulative multi-year ledger rollups or analytics aggregates: PostgreSQL `BIGINT`, validated via `Number.isSafeInteger` (`<= 9,007,199,254,740,991`) before serializing to JSON numbers (or stringified if an enterprise financial export ever exceeds `MAX_SAFE_INTEGER`).
- **Rounding & Allocation:** Discounts and VAT extractions use deterministic integer math (`Math.round` / `allocateProportionalTzs` in `@jerseytz/domain`) so line allocations always sum to the exact basket total without 1-shilling drift.

### 3.4 Referential & Historical Integrity

- **Immutable Financial Snapshots:** `order_items` and `orders` freeze `unit_price_tzs`, `unit_cost_tzs` (COGS at time of sale), `personalization_fee_tzs`, `tax_snapshot`, and address JSONB at checkout. Subsequent edits to catalogue prices or variant costs must **never** mutate historical orders.
- **Deletion Discipline:** Financial, order, payment, refund, and stock movement records use `RESTRICT` foreign keys and are never physically deleted when a product or customer is archived (`status = 'archived'` / `deleted_at`).

---

## 4. Transaction, Concurrency & Idempotency Conventions

`PrismaService.executeTransaction(fn, { maxWait: 3000, timeout: 8000 })` provides bounded interactive ACID transactions without hiding SQL semantics:

1. **Keep External I/O Outside Transactions:** Never call payment gateways, R2 object storage, or SMS/Email APIs inside an open `prisma.$transaction(...)` block. Commit durable DB state (and outbox rows) first, then execute external calls via BullMQ or post-commit handlers.
2. **Deadlock Prevention:** When reserving or adjusting multiple inventory `(variant_id, location_id)` rows in one transaction, always sort pairs deterministically by `(variant_id, location_id)` before acquiring locks.
3. **Atomic Conditional Guards:** For stock reservations and promo caps, use single-statement conditional SQL updates (`WHERE (on_hand - reserved - unavailable) >= $qty`) inside the transaction and abort with `409 CONFLICT` if affected rows `< 1`.
4. **Database Error Sanitization:** `classifyPrismaError()` (`src/common/utils/prisma-error.util.ts`) maps `P2002` (`409 CONFLICT`), `P2003`/`P2014` (`409 CONFLICT`), `P2025` (`404 NOT_FOUND`), `P2034` serialization conflict (`409 CONFLICT`), and `P1001`+ connectivity errors (`503 DATABASE_UNAVAILABLE`) without exposing SQL, table names, or hostnames.
