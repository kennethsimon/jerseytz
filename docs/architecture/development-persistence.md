# Temporary Development Persistence (`@jerseytz/dev-persistence`)

> **Important Architectural Notice:** `@jerseytz/dev-persistence` is a **transitional local development and automated testing package**. It is NOT a production database and is strictly disabled in `NODE_ENV=production`. Authoritative persistence will move to PostgreSQL 16 + Prisma inside `apps/api` starting in Phase 12.1.

## 1. Purpose

Before Phase 12.0, `@jerseytz/storefront` imported `11` file-backed repositories directly from `admin/lib/*` so that product edits, stock adjustments, discounts, CMS homepage changes, and store settings made in the local admin preview reflected immediately on the local storefront.

Extracting those `11` repositories into `@jerseytz/dev-persistence` accomplishes three goals simultaneously:

1. Eliminates `100%` of cross-application source imports (`apps/storefront` <-> `apps/admin`).
2. Preserves `100%` of existing local full-stack workflows and all `37` domain/repository unit tests.
3. Isolates every filesystem repository behind a single workspace boundary so Phases 12.1–12.4 can replace repository calls with `@jerseytz/api-client` HTTP calls module by module.

## 2. Included Repositories (`11` Total)

| Module       | Default File in `.dev-data/` | Responsibility                                                                                                             |
| ------------ | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `catalogue`  | `catalogue.json` + `media/`  | Products, variants, collections, clubs/national teams, leagues, brands, magic-byte validated local image uploads           |
| `inventory`  | `inventory.json`             | Locations (`dev-main`), stock levels, immutable stock movements, adjustments, transfers, stock counts                      |
| `orders`     | `orders.json`                | Customer/manual orders, draft orders, personalization print jobs, returns & restock records                                |
| `customers`  | `customers.json`             | Customer profiles, Tanzania addresses, custom segments, support tickets & internal/public notes                            |
| `payments`   | `payments.json`              | Payment transactions, reconciliation imports, refund approval workflows                                                    |
| `delivery`   | `delivery.json`              | Delivery zones, rates, courier providers, shipments & tracking events                                                      |
| `discounts`  | `discounts.json`             | Promo codes, automatic discounts, BXGY rules, free-delivery thresholds & redemption counters                               |
| `marketing`  | `marketing.json`             | Campaigns, scheduled flash sales & newsletter subscriber consent records                                                   |
| `storefront` | `storefront-cms.json`        | Draft vs published homepage sections, announcements, banners, navigation, pages, FAQs, size guides, SEO & revisions        |
| `analytics`  | `analytics-reports.json`     | Saved custom report definitions, report settings & pure 27-metric EAT analytics engine                                     |
| `settings`   | `system-settings.json`       | Business info, currency/VAT rules, staff accounts, 12 roles (`88` permissions), invitations, security policies & audit log |

## 3. Directory Resolution & Concurrency Mechanics

`resolveDevDataDirectory()` (`@jerseytz/config`) resolves the active data directory in deterministic order:

1. `JERSEYTZ_DEV_DATA_DIR` environment variable (must be an absolute path; used by Playwright E2E suites to isolate each test run in `os.tmpdir()`).
2. `JERSEYTZ_CATALOGUE_DIR` (legacy alias preserved for backward compatibility; must be an absolute path).
3. `<monorepo-root>/.dev-data` (falling back automatically to legacy `<monorepo-root>/apps/admin/.catalogue` if `.dev-data` has not been created yet and legacy data exists).

Each repository enforces:

- **Optimistic concurrency (`revision`):** Mutations must supply the current integer `revision`; stale writes fail with `HTTP 409 Conflict`.
- **Advisory lockfiles (`*.lock`) + atomic rename (`*.tmp` -> `*.json`):** Prevents torn JSON writes when Storefront and Admin access `.dev-data/` concurrently on a developer laptop.
- **File permissions (`0o700` dirs, `0o600` files):** Restricts local development files to the current OS user.

## 4. Server-Only & Production Fail-Closed Safeguards

1. `packages/dev-persistence/src/index.ts` begins with `import 'server-only'`, preventing Next.js Client Components from bundling any repository code.
2. `scripts/check-boundaries.mjs` statically rejects any import of `@jerseytz/dev-persistence` inside `'use client'` files.
3. In `NODE_ENV=production`:
   - Storefront server readers (`readStoreCatalogue`, `readPublicStorefrontCms`, `readLocalCheckoutConfiguration`) return static fallbacks without reading `.dev-data/`.
   - Storefront dev endpoints (`/api/dev-account`, `/api/checkout/simulate`, `/api/checkout/track`) and `/dev/*` pages return `404` (or `503` for `/api/newsletter/subscribe`).
   - Admin pages (`/admin/**`) and `/admin-api/**` routes return `404`.
