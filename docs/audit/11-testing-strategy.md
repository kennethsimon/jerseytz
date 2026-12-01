# 11 — Verification Evidence & Production Testing Strategy

---

## 1. Executed Test & Static Analysis Log (Real Audit Runs)

Every command below was executed directly during this audit on `2026-12-01` against commit `557c16c` using Node `v24.14.0`:

| Check | Command Executed | Exit Code | Duration | Verified Result |
| --- | --- | :---: | :---: | --- |
| Storefront TypeScript | `npx tsc --noEmit` (in `/`) | `0` | `~1.8s` | **`0` TypeScript errors** |
| Admin Route Gen + TypeScript | `cd admin && npm run typecheck` (`next typegen && tsc --noEmit`) | `0` | `~2.1s` | **`0` TypeScript errors** |
| Admin Domain & Repo Test Suite (`9` files) | `cd admin && npm test` | `0` | `356.4ms` | **`35 / 35` tests passed (`0` failed, `0` skipped)** |
| Storefront Bundled Photo Check | `node scripts/check-published-photos.mjs` *(against running `next dev` `:3000`)* | `1` | `312.5ms` | **`0 / 1` failed:** `Missing bundled clubs photo in the rendered homepage` *(Root cause: test asserts `/_next/static/media/clubs.*.webp` from `next build`, whereas `next dev` renders CMS string path `/images/collections/clubs.webp`)* |
| Admin Dependency Vulnerability Scan | `cd admin && npm audit --json` | `0` | `~0.9s` | **`0` vulnerabilities** across `62` packages (`18` prod, `6` dev, `39` optional) |
| Root Dependency Vulnerability Scan | `npm audit --json` (in `/`) | `1` | `~0.3s` | **`ENOLOCK`:** Root directory has no `package-lock.json` |
| ESLint Check | `ls eslint*` | N/A | — | **Not configured** in either `/` or `/admin` |

### 1.1 Breakdown of Existing Automated Tests (`admin/scripts/*.test.mjs`)
1. `dashboard.test.mjs` (`3` tests): Date range validation, revenue/status reconciliation across ranges, independent inventory snapshot.
2. `catalogue.test.mjs` (`4` tests): Storefront fixture parity, publication readiness & SKU uniqueness, automated/manual collection rules, dependency-aware deletion, optimistic locking & media persistence.
3. `inventory.test.mjs` (`5` tests): Full stock lifecycle (`receive`, `remove`, `damage`, `restore`, idempotency, negative guard), low-stock precedence, multi-location transfers, physical stock count drift detection, CSV export/import.
4. `orders.test.mjs` (`3` tests): Full lifecycle (`draft -> convert -> pay -> reserve -> personalization + rework -> partial/full dispatch -> deliver -> return & restock`), cancellation stock/job release & refund flag, revision conflict lock.
5. `customers.test.mjs` (`4` tests): `+255` phone normalization, duplicate guard, LTV/order stats excluding unpaid/cancelled orders, dynamic/custom segments, support ticket internal-note stripping (`sanitizeTicketForCustomer`).
6. `payments-delivery.test.mjs` (`3` tests): Payment retry without duplicate order, duplicate/overpayment detection, CSV statement reconciliation, refunds, delivery zone overlap guard, shipment lifecycle.
7. `discounts-marketing-cms.test.mjs` (`4` tests): Percentage/fixed/BXGY/free-delivery engine, flash sale expiry, newsletter consent, CMS draft vs published isolation, redirect loop guard, media dependency guard.
8. `analytics-reports.test.mjs` (`5` tests): `Africa/Dar_es_Salaam` boundaries, COGS coverage states (`complete`, `partial`, `unavailable`), retention cohorts, formula-safe CSV escaping, PostHog PII/search redaction.
9. `settings-rbac-security.test.mjs` (`4` tests): `74`-permission RBAC & route/location access, staff invitations, last-owner & self-elevation guards, audit redaction, tax snapshots & storefront settings projection.

---

## 2. Current Test Coverage Gaps

| Area | Current Coverage | Gap Severity |
| --- | --- | --- |
| Admin pure domain logic (`admin/lib/*/operations.ts`) | **High (`35` integration-style tests)** | Low |
| Storefront unit tests (`lib/bag.ts`, `lib/search.ts`, `lib/checkout/model.ts`, `lib/product-configuration.ts`) | **None (`0` storefront unit test files)** | **High (P1)** |
| HTTP Route Handler / API RBAC negative tests | **None automated** (verified manually via `curl` during audit) | **High (P1)** |
| PostgreSQL concurrency & race-condition tests (parallel checkouts on last jersey in stock) | **Not yet applicable** (JSON repos) | **Critical for Backend (P0)** |
| Browser End-to-End (Playwright) across Storefront & Admin | **None** | **High before Staging (P1)** |
| Automated Accessibility (`@axe-core/playwright`) | **None** | **Medium (P2)** |

---

## 3. Target Production Testing Architecture

### Layer 1: Fast Domain Unit Tests (`Vitest` — Target `< 3s` in CI)
- Migrate/keep all `35` existing domain tests and add storefront unit suites covering `lib/bag.ts`, `lib/product-configuration.ts`, `lib/checkout/model.ts` (`normalizeTanzaniaPhone`, `quoteDelivery`), and `packages/contracts` Zod DTO validators.

### Layer 2: Database & Concurrency Integration Tests (`Vitest` + `Testcontainers` PostgreSQL 16 & Redis 7)
- Spin up ephemeral PostgreSQL + Redis containers in CI and run real Prisma migrations (`prisma migrate deploy`).
- **Mandatory Concurrency Assertions:**
  1. Fire `20` simultaneous `POST /api/v1/checkout/orders` requests for a variant with `available = 3` -> assert exactly `3` succeed (`201`) and `17` fail (`409 INVENTORY_INSUFFICIENT_STOCK`), with final `reserved = 3` and zero negative balances.
  2. Fire `5` duplicate `POST /api/v1/checkout/orders` requests with identical `Idempotency-Key` -> assert exactly `1` `Order` row created.
  3. Fire `10` simultaneous promo redemptions on a code with `usage_limit_total = 2` -> assert `redemptions_count = 2`.
  4. Replay identical signed payment webhook `POST /api/v1/webhooks/payments/selcom` `3` times -> assert single state transition and single SMS/email outbox row.

### Layer 3: API Contract & RBAC Matrix Tests (`Supertest` against NestJS)
- Automatically iterate over representative endpoints in `/api/v1/admin/*` with sessions for `Support Agent`, `Warehouse Staff (Location B)`, `Print Operator`, `Finance`, and `Unauthenticated` to prove `401`/`403` enforcement and location-scope isolation.

### Layer 4: Critical-Path Playwright E2E + `@axe-core/playwright` (`Staging Gate`)
Automate `6` high-value browser journeys (Desktop `1440x900` + Mobile `390x844` iPhone viewport):
1. Guest browse -> select jersey + custom printing -> apply promo code -> Dar es Salaam checkout -> sandbox payment webhook -> confirmation & order tracking.
2. Customer registration -> OTP verify -> sign in -> guest bag/wishlist merge -> view order in `/account/orders` -> submit support ticket & verify internal staff reply stays hidden.
3. Admin create product + upload WebP -> publish -> verify immediate storefront visibility via `revalidateTag`.
4. Admin fulfill personalized order (`queued -> in_progress -> qc_passed -> pack -> dispatch`) -> verify customer tracking timeline updates.
5. Admin process return (`restockable`) + partial refund -> verify stock incremented and analytics net sales / refund ledger updated.
6. `@axe-core/playwright` WCAG 2.2 AA scan across `/`, `/shop`, `/products/[slug]`, `/bag`, `/checkout`, `/login`, `/admin`, `/admin/orders`, and `/admin/analytics` (`0` critical/serious violations).
