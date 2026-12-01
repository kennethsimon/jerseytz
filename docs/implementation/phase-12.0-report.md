# JerseyTZ — Phase 12.0 Implementation Report

## Monorepo Migration, Shared Packages, Engineering Standards & Pre-Backend Foundation

- **Date:** `2026-12-01`
- **Branch:** `chore/phase-12-monorepo-foundation` (branched from `main` at `51fdc07`)
- **Phase Status:** **Complete — Verified Ready for Phase 12.1 (NestJS + PostgreSQL Foundation)**

---

## 1. Executive Summary

Phase 12.0 successfully migrated the JerseyTZ repository from a coupled two-directory layout (root Next.js storefront importing `55` internal modules directly from nested `admin/lib/*`, without a root lockfile, ESLint config, storefront unit suite, browser E2E suite, or GitHub Actions CI) into a clean, reproducible **`pnpm` workspace monorepo** (`apps/storefront`, `apps/admin`, `packages/contracts`, `packages/domain`, `packages/config`, `packages/dev-persistence`).

All `146` existing pages (`23` storefront + `123` admin), visual designs, and local development workflows are preserved intact, while cross-application imports have been reduced from **`55` to `0`**, `as unknown` payload casts reduced from **`11` to `0`**, granular RBAC and location scoping enforced across all `12` `/admin-api/*` handlers, HTTP security headers (`CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`) and safe JSON-LD serialization enabled across both apps, and full CI quality gates (`56` unit/domain/RBAC tests + `11` Playwright browser/responsive/WCAG AA accessibility/sync/fail-closed tests + `2` published-photo checks + `0`-warning Next.js `16.4.6` production builds) verified end to end.

---

## 2. Repository Changes (Final Directory Structure)

```text
jerseytz/
├── .editorconfig
├── .env.example
├── .gitignore
├── .nvmrc                                  # Node 22 LTS
├── .prettierignore
├── .prettierrc.json
├── .github/
│   └── workflows/
│       └── ci.yml                          # Two-job blocking GitHub Actions CI
├── AGENTS.md
├── README.md
├── eslint.config.mjs                       # ESLint 9 flat config + boundary rules
├── package.json                            # Root workspace scripts & pnpm@12.23.0
├── playwright.config.ts                    # 4-server isolated dev + prod E2E config
├── pnpm-lock.yaml                          # Single committed workspace lockfile
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── apps/
│   ├── storefront/                         # @jerseytz/storefront (Next.js 16.4.6, :3000)
│   │   ├── .env.example
│   │   ├── app/                            # 23 page.tsx routes + 5 /api/* route handlers
│   │   ├── components/
│   │   ├── lib/
│   │   ├── next.config.ts                  # Security headers, /faq -> /help, transpilePackages
│   │   ├── package.json
│   │   ├── public/
│   │   ├── scripts/check-published-photos.mjs
│   │   ├── tests/                          # Vitest storefront unit & API security suite
│   │   ├── tsconfig.json
│   │   └── vitest.config.ts
│   └── admin/                              # @jerseytz/admin (Next.js 16.4.6, :3001)
│       ├── .env.example
│       ├── app/                            # 123 page.tsx routes + 12 /admin-api/* handlers + robots.ts
│       ├── components/
│       ├── lib/                            # Access guard, API RBAC guard & re-export shims
│       ├── next.config.ts                  # Security headers & transpilePackages
│       ├── package.json
│       ├── public/
│       ├── scripts/                        # 10 node:test domain & RBAC suites (37 tests)
│       └── tsconfig.json
├── packages/
│   ├── contracts/                          # @jerseytz/contracts (public vs private DTOs & validators)
│   │   ├── src/{catalogue,common,customers,delivery,discounts,identity,inventory,orders,payments,settings,storefront}/
│   │   └── tests/contracts.test.ts
│   ├── domain/                             # @jerseytz/domain (pure TZS, TZ geography, print, CSV, JSON-LD)
│   │   ├── src/{catalogue,delivery,discounts,geography,inventory,money,orders,personalization,validation}/
│   │   └── tests/domain.test.ts
│   ├── config/                             # @jerseytz/config (env safety, CSP/HSTS headers, CSRF origin)
│   │   ├── src/{env.ts,security-headers.ts,index.ts}
│   │   └── tests/config.test.ts
│   └── dev-persistence/                    # @jerseytz/dev-persistence (server-only local JSON stores)
│       ├── src/{analytics,catalogue,customers,delivery,discounts,inventory,marketing,orders,payments,settings,storefront}/
│       └── tests/persistence.test.ts
├── infra/
│   └── README.md                           # Reserved for Phase 12.1 Docker Compose (PostgreSQL 16, Redis 7)
├── scripts/
│   ├── check-boundaries.mjs                # Static DAG, server-only & cast enforcement
│   ├── migrate-dev-data.mjs                # Non-destructive admin/.catalogue -> .dev-data migrator
│   └── run-dev.mjs                         # Concurrent storefront + admin preview launcher
├── tests/
│   └── e2e/                                # Playwright smoke, responsive, Axe a11y, sync & fail-closed specs
└── docs/
    ├── architecture/{monorepo.md,dependency-boundaries.md,domain-packages.md,development-persistence.md}
    ├── audit/                              # Preserved 14 audit docs + updated remediation backlog
    ├── development/{getting-started.md,environment-variables.md,testing.md,ci.md,migration-guide.md}
    └── implementation/
        ├── phase-12.0-report.md
        └── screenshots/                    # Local Playwright PNG visual verification captures
```

---

## 3. Architecture Decisions & Baseline Corrections

1. **Four Active Shared Packages (No Fake Skeletons):** Implemented `@jerseytz/contracts`, `@jerseytz/domain`, `@jerseytz/config`, and `@jerseytz/dev-persistence`. Intentionally did **not** create placeholder `apps/api` or `packages/api-client` packages in Phase 12.0 so every workspace package contains real, tested production-grade TypeScript (`ADR-001`–`ADR-007` documented in [docs/architecture/monorepo.md](../architecture/monorepo.md)).
2. **Baseline Verification Corrections Against Earlier Audit Prose:**
   - **Page count (`page.tsx`):** Verified **`146` total pages** (`23` storefront + `123` admin). Earlier audit prose had cited `113` because `find -maxdepth 6` omitted `33` depth-7 nested admin pages under `apps/admin/app/(staff)/admin/...`.
   - **Granular permissions (`PERMISSION_IDS`):** Verified **`88` unique permissions** across `14` modules (earlier audit prose cited `74`).
   - **Default inventory location ID:** Verified `'dev-main'` in `inventory/model.ts` and aligned `@jerseytz/contracts` and `apps/admin/lib/access.ts` accordingly.
3. **Real Bugs Discovered & Fixed During Phase 12.0 Verification:**
   - **Conditional React Hook Violation (`apps/admin/components/settings/BusinessAndCommerceSettingsViews.tsx:954`):** Surfaced by ESLint `react-hooks/rules-of-hooks` (`canEdit && useState(...)` pattern inside JSX) and fixed cleanly.
   - **Next.js 16 `127.0.0.1` vs `localhost` Origin Mismatch (`isSameOriginRequest`):** Next.js 16 `next dev` normalizes `request.url` to `http://localhost:<port>` even when accessed via `http://127.0.0.1:<port>`, which caused strict `request.headers.get('origin') !== new URL(request.url).origin` checks to reject valid `127.0.0.1` browser mutations with `HTTP 403`. Fixed securely via `isSameOriginRequest` (`@jerseytz/config`) verifying `Origin` against target `Host` + protocol while still rejecting cross-port and cross-site origins.
   - **Swallowed `notFound()` in `/admin-api/settings` (`HTTP 500` -> `HTTP 404`):** Surfaced by `prod-fail-closed.spec.ts` against compiled production admin; fixed via explicit `isAdminPreviewEnabled()` `404` early return and `unstable_rethrow(error)`.
   - **WCAG 2.1 AA Accessibility Fixes:** Surfaced by `@axe-core/playwright` and resolved without altering visual design:
     - Storefront utility language switcher (`Header.tsx`) and bag wishlist action (`BagContents.tsx`) `label-content-name-mismatch` (`WCAG 2.5.3`).
     - Storefront bag delivery note contrast on `#f5f5f5` surface (`#757575` `4.19:1` -> `#626262` `5.5:1`, matching `checkout.css`).
     - Admin brand/search accessible labels (`AdminShell.tsx`) and valid HTML5 `<dl> > <div> > <dt>/<dd>` structure in `OrdersListing.tsx` and `InventoryListing.tsx`.

---

## 4. Measured Migration Statistics

| Metric                                                                           | Measured Value                                                                                                                                                              |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tracked files moved (`git diff -M30% main`)                                      | `420` (plus `14` moved & heavily refactored files; `1` obsolete `admin/package-lock.json` deleted)                                                                          |
| New workspace files created (code, tests, configs, CI, docs)                     | `140`                                                                                                                                                                       |
| Existing root files modified in place (`.gitignore`, `README.md`, audit backlog) | `5`                                                                                                                                                                         |
| Shared `@jerseytz/*` packages introduced                                         | `4` (`contracts`, `domain`, `config`, `dev-persistence`)                                                                                                                    |
| Cross-application source imports (`storefront <-> admin`)                        | Reduced from **`55` imports across `19` files** to **`0`**                                                                                                                  |
| Unsafe `as unknown` payload casts                                                | Reduced from **`11`** to **`0`**                                                                                                                                            |
| Existing admin domain tests preserved                                            | **`35 / 35`** (`100%` preserved)                                                                                                                                            |
| New automated tests introduced                                                   | **`34` new tests** (`12` shared-package Vitest + `7` storefront Vitest + `2` admin API RBAC `node:test` + `2` photo-mode checks + `11` Playwright E2E/responsive/Axe tests) |
| Total automated test cases passing                                               | **`69` total** (`56` unit/domain/RBAC + `2` photo checks + `11` Playwright browser specs)                                                                                   |

---

## 5. Verification Evidence

Every command below was executed on this branch (`Node v22.23.2`, `pnpm 12.23.0`) and verified prior to completion:

| Check                                          | Exact Command                                                                                 | Exit Code | Actual Result & Counts                                                                                                                                                                                         |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------- | :-------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frozen-lockfile install                        | `pnpm install --frozen-lockfile`                                                              |    `0`    | `Scope: all 7 workspace projects · Lockfile is up to date` (`94ms`)                                                                                                                                            |
| Peer dependency check                          | `pnpm peers check`                                                                            |    `0`    | `No peer dependency issues found`                                                                                                                                                                              |
| Dependency security audit                      | `pnpm audit`                                                                                  |    `0`    | `No known vulnerabilities found` (`0` vulnerabilities)                                                                                                                                                         |
| Architecture boundaries                        | `pnpm check:boundaries`                                                                       |    `0`    | `Workspace boundaries verified (0 cross-app imports, 0 client leaks, 0 circular dependencies).`                                                                                                                |
| Workspace ESLint                               | `pnpm lint`                                                                                   |    `0`    | `0` errors (`4` non-blocking `react-hooks/exhaustive-deps` warnings) across apps, packages, scripts, and E2E specs                                                                                             |
| Prettier formatting                            | `pnpm format:check`                                                                           |    `0`    | `All matched files use Prettier code style!`                                                                                                                                                                   |
| Workspace TypeScript                           | `pnpm typecheck`                                                                              |    `0`    | `0` errors across all `4` packages + `next typegen && tsc --noEmit` in both apps                                                                                                                               |
| Unit, domain & RBAC tests                      | `pnpm test`                                                                                   |    `0`    | **`56 / 56` passed** (`contracts`: `3`, `domain`: `4`, `config`: `4`, `dev-persistence`: `1`, `storefront`: `7`, `admin`: `37`)                                                                                |
| Storefront prod build                          | `NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3102 pnpm build:storefront`                            |    `0`    | Next.js `16.4.6` (Turbopack) built `38/38` static/SSG pages + dynamic routes with **`0` warnings**                                                                                                             |
| Admin prod build                               | `pnpm build:admin`                                                                            |    `0`    | Next.js `16.4.6` (Turbopack) built all `123` admin routes + `12` API routes + `/robots.txt` with **`0` warnings**                                                                                              |
| Photo check (production)                       | `STOREFRONT_TEST_URL=http://127.0.0.1:3104 STOREFRONT_TEST_MODE=production pnpm test:photos`  |    `0`    | `1 / 1` passed (`687ms`) — all 5 homepage collection/campaign WebPs return `200 image/*`                                                                                                                       |
| Photo check (development)                      | `STOREFRONT_TEST_URL=http://127.0.0.1:3105 STOREFRONT_TEST_MODE=development pnpm test:photos` |    `0`    | `1 / 1` passed (`153ms`)                                                                                                                                                                                       |
| Playwright browser E2E, responsive, Axe & sync | `CAPTURE_E2E_SCREENSHOTS=1 pnpm test:e2e`                                                     |    `0`    | **`11 / 11` passed** (`33.2s`) across 4 projects (`storefront-dev-integration`, `admin-dev-preview`, `storefront-prod-smoke`, `prod-fail-closed`), `0` critical/serious Axe violations across 10 scanned pages |

---

## 6. Visual Verification Screenshots

Captured automatically during `CAPTURE_E2E_SCREENSHOTS=1 pnpm test:e2e` at `1440×900` desktop viewport and saved locally under `docs/implementation/screenshots/` _(gitignored per `.gitignore` so un-cleared reference jersey/brand photography is not committed into public Git history; regenerate anytime via `CAPTURE_E2E_SCREENSHOTS=1 pnpm test:e2e`)_:

1. **Storefront Homepage:** `docs/implementation/screenshots/storefront-homepage.png` (`1.0 MB`)
2. **Storefront Catalogue (`/shop`):** `docs/implementation/screenshots/storefront-catalogue.png` (`222 KB`)
3. **Storefront Product Detail (`/products/argentina`):** `docs/implementation/screenshots/storefront-pdp.png` (`200 KB`)
4. **Storefront Checkout (`/checkout`):** `docs/implementation/screenshots/storefront-checkout.png` (`80 KB`)
5. **Admin Overview (`/admin`):** `docs/implementation/screenshots/admin-overview.png` (`187 KB`)
6. **Admin Products (`/admin/products`):** `docs/implementation/screenshots/admin-products.png` (`171 KB`)
7. **Admin Inventory (`/admin/inventory`):** `docs/implementation/screenshots/admin-inventory.png` (`189 KB`)
8. **Admin Orders (`/admin/orders`):** `docs/implementation/screenshots/admin-orders.png` (`121 KB`)
9. **Admin Analytics (`/admin/analytics`):** `docs/implementation/screenshots/admin-analytics.png` (`162 KB`)

---

## 7. Audit Remediation Mapping

| Backlog ID | Phase 12.0 Classification | Supporting Evidence                                                                                                                                                                                                        |
| ---------- | :-----------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `REM-001`  |  **Partially resolved**   | `55 -> 0` cross-app imports (`pnpm check:boundaries`); shared contracts extracted; NestJS HTTP client transport pending Phase 12.1–12.4                                                                                    |
| `REM-002`  |        **Pending**        | Isolated into `@jerseytz/dev-persistence` (`server-only`); PostgreSQL 16 + Prisma scheduled for Phase 12.1                                                                                                                 |
| `REM-003`  |        **Pending**        | Startup fail-closed guard in `@jerseytz/config`; production Staff IAM + TOTP MFA scheduled for Phase 12.2                                                                                                                  |
| `REM-004`  |        **Pending**        | Customer IAM & `AccountService` scheduled for Phase 12.4                                                                                                                                                                   |
| `REM-005`  |        **Pending**        | Live Tanzania payment gateway & HMAC webhooks scheduled for Phase 12.5                                                                                                                                                     |
| `REM-006`  |       **Resolved**        | `pnpm-workspace.yaml`, `pnpm-lock.yaml`, unified Next `16.4.6` / React `19.3.1`, `.gitignore` hygiene, `pnpm audit` `0` vulns                                                                                              |
| `REM-007`  |  **Partially resolved**   | Granular RBAC + location scope enforced across all `12` `/admin-api/*` handlers (`authorizeStaffApi`); NestJS guards pending Phase 12.2                                                                                    |
| `REM-008`  |        **Pending**        | Cloudflare R2 media pipeline & commercial asset rights clearance scheduled before launch                                                                                                                                   |
| `REM-009`  |        **Pending**        | Pre-launch PDP/Auth sample disclaimers intentionally retained until live stock & legal policies are active                                                                                                                 |
| `REM-010`  |        **Pending**        | Redis rate limiting scheduled for Phase 12.1 / 12.9                                                                                                                                                                        |
| `REM-011`  |       **Resolved**        | `apps/storefront/next.config.ts` + `apps/admin/next.config.ts` emit `CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `/faq -> /help` redirect, and omit `X-Powered-By` |
| `REM-012`  |        **Pending**        | Dynamic backend-driven `sitemap.ts` scheduled for Phase 12.7 / 12.9                                                                                                                                                        |
| `REM-013`  |        **Pending**        | Live `/contact` `ContactService` scheduled for Phase 12.4 / 12.8                                                                                                                                                           |
| `REM-014`  |       **Resolved**        | `check-published-photos.mjs` fixed for `production` & `development`; Vitest + Playwright + Axe + GitHub Actions CI operational                                                                                             |
| `REM-015`  |  **Partially resolved**   | `serializeSafeJsonLd` (`\u003c` escaping) & `Referrer-Policy: no-referrer` resolved; `HttpOnly` guest order cookie pending Phase 12.4                                                                                      |
| `REM-016`  |       **Resolved**        | Root `eslint.config.mjs` (ESLint 9) + `.prettierrc.json` operational (`0` errors)                                                                                                                                          |
| `REM-017`  |  **Partially resolved**   | All `11` `as unknown` casts eliminated via runtime validators; NestJS DTO pipes pending Phase 12.1                                                                                                                         |
| `REM-018`  |  **Partially resolved**   | `/order/confirmation/[reference]` consolidated into `permanentRedirect` to `/order-confirmation/[reference]`                                                                                                               |
| `REM-019`  |  **Partially resolved**   | `@media (prefers-reduced-motion: reduce)` added to `apps/admin/app/admin.css`; client chunk splitting deferred post-launch                                                                                                 |

---

## 8. Known Limitations

1. **No Production Backend (`apps/api`) Yet:** NestJS service, Prisma schema, PostgreSQL 16 database, and Redis/BullMQ workers are intentionally out of scope for Phase 12.0 and begin in Phase 12.1.
2. **Static Production Storefront Data:** In `NODE_ENV=production`, `@jerseytz/storefront` renders bundled static seed products and disables simulated checkout (`/api/checkout/simulate` -> `404`), while `@jerseytz/admin` fails closed (`404` on `/admin` and `/admin-api/*`).
3. **No Live Authentication or Payment Gateways:** Customer login/registration, staff credentials/MFA, and M-Pesa/Airtel/Mixx/HaloPesa/Card gateways remain disabled outside local preview/simulation modes.
4. **Transitional Local Persistence:** Local development synchronization still uses `@jerseytz/dev-persistence` (`<repo-root>/.dev-data/*.json`) until domain modules cut over to PostgreSQL in Phases 12.1–12.8.
5. **Unresolved Test Failures / Unavailable Tools:** **None** (`0` failing tests; Node 22, `pnpm`, Vitest, `node:test`, ESLint, TypeScript, Next.js 16 Turbopack, and Playwright Chromium all executed locally).

---

## 9. Developer Quick Start

```bash
# 1. Install pinned workspace dependencies
pnpm install --frozen-lockfile

# 2. Launch Storefront (:3000) and Admin Preview (:3001/admin) concurrently
pnpm dev

# 3. Run full static + unit + production build verification
pnpm check

# 4. Run browser E2E, responsive, accessibility & fail-closed verification
pnpm test:e2e
```

---

## 10. Phase 12.1 Readiness Verdict

**READY FOR PHASE 12.1.**

- **Blockers before starting Phase 12.1 (`NestJS + PostgreSQL + Prisma + Docker Compose Foundation`):** **None.**
- Shared DTOs (`@jerseytz/contracts`), pure integer `TZS` / Tanzania NBS geography / validation domain utilities (`@jerseytz/domain`), runtime environment safety (`@jerseytz/config`), workspace TypeScript/ESLint/Prettier configs, and automated Playwright + CI regression gates are all in place to support introducing `apps/api` and `infra/docker-compose.yml` safely without destabilizing `apps/storefront` or `apps/admin`.
