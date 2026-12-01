# 14 — Sequenced Production Implementation Roadmap

This roadmap sequences the transition from the audited Phase 11.10 dual-Next.js repository into a production-ready Tanzanian e-commerce platform **without rewriting any approved storefront or administrative screens**.

```mermaid
flowchart LR
    P0["12.0 Pre-Backend Hygiene (0.5d)"] --> P1["12.1 Monorepo, NestJS Core & PostgreSQL Schema (4d)"]
    P1 --> P2["12.2 Staff & Customer IAM + RBAC Guards (5d)"]
    P2 --> P3["12.3 Catalogue, R2 Media & Multi-Location Inventory (5d)"]
    P3 --> P4["12.4 Cart, Checkout, Orders, Print & Fulfillment (6d)"]
    P4 --> P5["12.5 TZ Payment Gateway, Webhooks & Refunds (5d)"]
    P3 --> P6["12.6 Discounts, Marketing & Storefront CMS + ISR (4d)"]
    P5 --> P7["12.7 Customers, Segments, Support & Notifications (3d)"]
    P6 --> P7
    P7 --> P8["12.8 SQL Analytics, Reports, Settings & Audit (3d)"]
    P8 --> P9["12.9 Security Hardening, Playwright E2E & Load Tests (4d)"]
    P9 --> P10["12.10 Staging Burn-In, Licensed Assets & Go-Live (3d)"]
```

---

## Phase-by-Phase Engineering Plan (~6–8 Weeks Total)

### Phase 12.0 — Pre-Backend Workspace Hygiene (`0.5 Day`)
- **Scope:** Resolve `REM-006`, `REM-014` (script fix), `REM-016`, `REM-018`.
- **Deliverables:** `pnpm-workspace.yaml` (`apps/storefront`, `apps/admin`, `apps/api`, `packages/contracts`), pinned Next `16.4.6` / React `19.3.1`, committed `pnpm-lock.yaml`, `*.tsbuildinfo` in `.gitignore`, root `next.config.ts` (`/faq -> /help` redirect + `poweredByHeader: false`), ESLint flat config, and updated `check-published-photos.mjs`.
- **Exit Criteria:** `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm audit` all exit `0`.

### Phase 12.1 — NestJS Scaffold, Shared Contracts & PostgreSQL 16 Foundation (`4 Days`)
- **Scope:** Bootstrap `apps/api` (NestJS 11, Prisma 6, BullMQ, `@nestjs/swagger`, Pino logger, `/health/*`), Docker Compose (`postgres:16`, `redis:7`, `minio`), and author initial Prisma schema + seed script porting pure fixtures from `admin/lib/*/model.ts`.
- **Deliverables:** Running `/api/v1/docs` OpenAPI spec, `packages/contracts` shared DTOs/TZS formatters/TZ validators, `idempotency_keys` middleware, and boot-time guard rejecting `JERSEYTZ_ADMIN_PREVIEW` in `staging`/`production`.
- **Exit Criteria:** `prisma migrate deploy` + seed succeeds cleanly in Testcontainers CI.

### Phase 12.2 — Staff & Customer IAM, Sessions, TOTP MFA & Granular RBAC (`5 Days`)
- **Scope:** Resolve `REM-003`, `REM-004`, `REM-007`.
- **Deliverables:** `IamStaffModule` (`Argon2id`, TOTP MFA, `jtz_staff_sid` cookie, `PermissionsGuard`, `LocationScopeGuard`) + `/admin/login`, `/admin/mfa`, `/admin/accept-invite` UI pages; `IamCustomerModule` + concrete `HttpAuthenticationService` & `HttpAccountService` (`GuestShoppingMerge`) activating `/login`, `/register`, `/verify`, `/forgot-password`, `/reset-password`, and `/account/*`.
- **Exit Criteria:** Zero `undefined` auth/account services remain; automated RBAC matrix test proves `401`/`403` across roles and locations.

### Phase 12.3 — Catalogue, Cloudflare R2 Media & Multi-Location Inventory (`5 Days`)
- **Scope:** Port `admin/lib/catalogue` and `admin/lib/inventory` pure operations into NestJS `CatalogueModule`, `MediaModule`, and `InventoryModule`; replace `lib/local-catalogue.ts` and `/admin-api/{catalogue,inventory}`.
- **Deliverables:** R2 presigned upload + Sharp/magic-byte verification, multi-location stock transfers, blind/guided stock counts, CSV import/export, dynamic `app/sitemap.ts` (`REM-012`), and Next.js `revalidateTag('catalogue')` webhook.
- **Exit Criteria:** Publishing a product or adjusting stock in `apps/admin` updates `apps/storefront` in `NODE_ENV=production` within `< 2s`.

### Phase 12.4 — Checkout, Orders, Personalization Queue, Fulfillment & Returns (`6 Days`)
- **Scope:** Port `OrdersModule`, `PersonalizationModule`, and `FulfillmentDeliveryModule`.
- **Deliverables:** Atomic SQL stock reservation (`SELECT ... FOR UPDATE` / conditional `UPDATE`), 15-minute BullMQ reservation expiry worker, print job QC/rework queue, partial/full shipment dispatch, packing slips, return inspection & restocking, and `HttpOnly` guest order-access cookie (`REM-015`).
- **Exit Criteria:** `20`-way parallel checkout concurrency test passes with `0` oversells and `0` duplicate orders.

### Phase 12.5 — Tanzania Payment Gateway, Signed Webhooks, Refunds & Reconciliation (`5 Days`)
- **Scope:** Resolve `REM-005`.
- **Deliverables:** `PaymentGatewayPort` + live Selcom / Snippe / AzamPay adapter (M-Pesa, Mixx by Yas, Airtel Money, HaloPesa, Card) + COD workflow, `POST /api/v1/webhooks/payments/:provider` (HMAC + replay ledger), BullMQ status poller, dual-control refunds, and CSV statement reconciliation.
- **Exit Criteria:** Sandbox mobile-money push, timeout recovery, webhook replay deduplication, and partial refund tests pass end-to-end.

### Phase 12.6 — Discounts, Marketing, Newsletter & Storefront CMS (`4 Days`)
- **Scope:** Resolve `REM-001` for CMS/Discounts/Marketing.
- **Deliverables:** Atomic promo redemption caps, flash-sale scheduler, newsletter double opt-in, draft/published CMS revisions, redirect loop guard, and `revalidateTag('cms-shell')` integration.
- **Exit Criteria:** Homepage Visual Editor publish & revision rollback reflect live on production-built storefront.

### Phase 12.7 — Customers CRM, Segments, Support Desk & Multi-Channel Notifications (`3 Days`)
- **Scope:** Resolve `REM-013` + `CustomersSupportModule` + `NotificationsModule`.
- **Deliverables:** Live `/contact` -> `SupportTicket` pipeline, customer-safe ticket projection, dynamic segment SQL evaluator, Resend/SES email templates, and Tanzania `+255` SMS notifications (order confirmed, shipped, OTP).
- **Exit Criteria:** End-to-end support thread between `/account/support` and `/admin/support/[id]` verified with zero internal-note leakage.

### Phase 12.8 — SQL Analytics, Custom Reports, Store Settings & Audit Logs (`3 Days`)
- **Scope:** Replace in-memory `analytics/engine.ts` dataset loader with indexed `Africa/Dar_es_Salaam` PostgreSQL aggregations + `SettingsModule` + `AuditHealthModule`.
- **Deliverables:** All `13` analytics workspaces & `4` report views backed by SQL, COGS coverage tracking, formula-safe CSV streaming, maintenance/feature/tax settings bridge, and append-only redacted `audit_logs`.
- **Exit Criteria:** Analytics benchmark `< 250ms` p95 on `50,000` seeded orders; report totals match order/payment ledgers to the exact shilling.

### Phase 12.9 — Security Hardening, Copy Cleanup, Playwright E2E & Load Testing (`4 Days`)
- **Scope:** Resolve `REM-009`, `REM-010`, `REM-011`, `REM-014`, `REM-017`.
- **Deliverables:** Redis rate limiters, `CSP`/`HSTS`/`X-Frame-Options` headers, removal of all PDP/Auth sample/pending copy, `6`-journey Playwright E2E + `@axe-core/playwright` suite, and k6 flash-sale load test.
- **Exit Criteria:** `0` critical/high security findings, `0` serious axe-core violations, `100%` E2E pass rate.

### Phase 12.10 — Licensed Media Cutover, Staging Burn-In & Tanzania Go-Live (`3 Days`)
- **Scope:** Resolve `REM-008` + Go-Live Checklist (`13-production-readiness.md`).
- **Deliverables:** Upload licensed jersey photography/brand marks (`license_status = 'cleared'`), execute PostgreSQL PITR restore drill, run real-money TZS smoke transactions across M-Pesa / Mixx / Airtel / HaloPesa / Card, train Dar es Salaam fulfillment & print staff, and cut DNS over to production.
- **Exit Criteria:** All Go-Live Checklist gates signed off.
