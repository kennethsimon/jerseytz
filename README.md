# JerseyTZ

Premium football jersey e-commerce platform and operational control plane targeting the Tanzanian market (`TZS`, integer shillings).

---

## Architecture Overview

JerseyTZ is organized as a **TypeScript `pnpm` workspace monorepo** separating customer-facing presentation, administrative operations, shared domain contracts, pure business rules, runtime configuration, and temporary development persistence.

```text
jerseytz/
├── apps/
│   ├── storefront/          # @jerseytz/storefront — Customer-facing Next.js 16 App Router storefront (:3000)
│   └── admin/               # @jerseytz/admin — Staff operational Next.js 16 App Router platform (:3001)
├── packages/
│   ├── contracts/           # @jerseytz/contracts — Public vs private DTOs, enums & runtime validators
│   ├── domain/              # @jerseytz/domain — Pure TZS money, TZ geography, personalization & order rules
│   ├── config/              # @jerseytz/config — Environment validation, security headers & same-origin guards
│   └── dev-persistence/     # @jerseytz/dev-persistence — Server-only local JSON persistence (dev/test only)
├── infra/                   # Reserved for Phase 12.1+ local Docker Compose infrastructure (PostgreSQL 16, Redis 7)
├── scripts/                 # Workspace orchestration, boundary checks & legacy data migration utilities
├── tests/e2e/               # Playwright browser, responsive, WCAG AA accessibility & fail-closed suites
└── docs/                    # Architecture ADRs, developer guides, repository audit & implementation reports
```

### Target Production Backend Architecture (Phase 12.1+)

```text
Next.js Storefront (apps/storefront)
        ↓  HTTPS / Typed Contracts (@jerseytz/contracts)
NestJS Modular Monolith API (apps/api — Phase 12.1+)
        ↑  HTTPS / Staff Session + Granular RBAC
Next.js Admin (apps/admin)

NestJS → PostgreSQL 16 (Prisma ACID transactions & inventory reservations)
NestJS → Redis 7 / BullMQ (rate limiting, cache invalidation, async jobs)
NestJS → Cloudflare R2 + CDN (signed uploads & cleared commercial imagery)
NestJS → Tanzania Payment Gateway (M-Pesa, Mixx by Yas, Airtel Money, HaloPesa, Cards)
NestJS → Notification Providers (Transactional SMS & Email)
```

---

## Technology Stack

- **Runtime & Package Manager:** Node.js `>=22.18.0` LTS (`.nvmrc` pinned to `22`) · `pnpm@12.23.0`
- **Applications:** Next.js `16.4.6` (App Router, Turbopack) · React `19.3.1` · TypeScript `5.9.3` (`strict: true`)
- **Quality & Verification:** ESLint `9` (Flat Config) · Prettier `3` · Vitest `5` · Node `node:test` · Playwright `1.65` + `@axe-core/playwright`
- **CI:** GitHub Actions (`.github/workflows/ci.yml`)

---

## Prerequisites & Installation

1. Install **Node.js 22 LTS** (`nvm use` at repository root) and **`pnpm`** (`corepack enable` or `npm install -g pnpm@12.23.0`).
2. Install workspace dependencies using the committed lockfile:

```bash
pnpm install --frozen-lockfile
```

3. Copy environment templates for local development if customizing ports or origins:

```bash
cp .env.example .env.local
cp apps/storefront/.env.example apps/storefront/.env.local
cp apps/admin/.env.example apps/admin/.env.local
```

4. _(Optional)_ If upgrading from a pre-monorepo checkout that stored local data in `admin/.catalogue/`, migrate your local data non-destructively to `.dev-data/`:

```bash
node scripts/migrate-dev-data.mjs --apply
```

---

## Workspace Commands

### Development

| Command               | Description                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`            | Starts `@jerseytz/storefront` (`http://127.0.0.1:3000`) and `@jerseytz/admin` preview (`http://127.0.0.1:3001/admin`) concurrently |
| `pnpm dev:storefront` | Starts only the customer storefront on port `3000`                                                                                 |
| `pnpm dev:admin`      | Starts only the administrative dashboard in explicit local preview mode (`JERSEYTZ_ADMIN_PREVIEW=1`) on port `3001`                |

### Quality Gates, Testing & Production Builds

| Command                 | Description                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| `pnpm check`            | Runs boundary verification, ESLint, TypeScript typecheck, unit/domain tests, and both production builds      |
| `pnpm check:boundaries` | Enforces zero cross-app imports, zero `as unknown` casts, and strict package dependency DAG                  |
| `pnpm lint`             | Runs workspace boundary verification and ESLint 9 across apps, packages, scripts, and E2E tests              |
| `pnpm format:check`     | Verifies Prettier formatting across packages, configs, workflows, scripts, and tests                         |
| `pnpm typecheck`        | Runs `next typegen && tsc --noEmit` across all workspace packages and applications                           |
| `pnpm test`             | Runs all shared-package Vitest suites, storefront unit/security tests, and 37 admin domain/RBAC tests        |
| `pnpm test:photos`      | Verifies homepage collection and campaign photography in `production` or `development` mode                  |
| `pnpm test:e2e`         | Runs Playwright E2E, responsive, `@axe-core/playwright` accessibility, dev sync, and prod fail-closed suites |
| `pnpm build`            | Builds shared types and production bundles for `@jerseytz/storefront` and `@jerseytz/admin`                  |
| `pnpm build:storefront` | Builds `@jerseytz/storefront` for production                                                                 |
| `pnpm build:admin`      | Builds `@jerseytz/admin` for production                                                                      |

---

## Application Ports

| Service                            | Default Local Port | Playwright E2E Port | Notes                                                                   |
| ---------------------------------- | :----------------: | :-----------------: | ----------------------------------------------------------------------- |
| `@jerseytz/storefront` (dev)       |       `3000`       |       `3100`        | Reads published local state from `.dev-data/` in `NODE_ENV=development` |
| `@jerseytz/admin` (dev preview)    |       `3001`       |       `3101`        | Requires `NODE_ENV=development` + `JERSEYTZ_ADMIN_PREVIEW=1`            |
| `apps/api` (planned Phase 12.1+)   |       `3002`       |          —          | Reserved for NestJS REST API                                            |
| `@jerseytz/storefront` (prod test) |         —          |       `3102`        | Used by Playwright `storefront-prod-smoke` & `prod-fail-closed`         |
| `@jerseytz/admin` (prod test)      |         —          |       `3103`        | Verifies `/admin` and `/admin-api/*` fail closed (`404`) in production  |

---

## Development Data Handling

- In `NODE_ENV=development`, `@jerseytz/dev-persistence` stores local JSON state and uploaded preview media inside `<repo-root>/.dev-data/` (overrideable with an absolute `JERSEYTZ_DEV_DATA_DIR`, e.g. for isolated Playwright E2E test runs).
- `.dev-data/`, `.catalogue/`, `*.lock`, and `*.tmp` are strictly excluded via `.gitignore` so local customer/order test records are never committed.
- **Production fail-closed guarantee:** When `NODE_ENV=production`, `@jerseytz/admin` disables all `/admin` pages and `/admin-api/*` endpoints (`HTTP 404`), `@jerseytz/storefront` disables `/dev/*`, `/api/dev-account`, and `/api/checkout/simulate` (`HTTP 404`), and `@jerseytz/config` throws a fatal startup error if `JERSEYTZ_ADMIN_PREVIEW=1` or `JERSEYTZ_SIMULATE_PAYMENTS=true` is set in staging or production.

---

## Known Production Limitations (Pre-Phase 12.1)

Phase 12.0 establishes the monorepo, shared packages, security baseline, CI, and regression test harness. The following production systems are intentionally scheduled for Phases 12.1–12.10 and are **not yet implemented**:

1. **Authoritative Backend & Database (`Phase 12.1`):** NestJS `apps/api` and PostgreSQL 16 + Prisma schema are not yet implemented; production storefront renders static bundled seed products only.
2. **Staff & Customer Authentication (`Phases 12.2 & 12.4`):** Argon2id credentials, TOTP MFA, OTP verification, and `HttpOnly` database/Redis sessions are pending.
3. **Real Payment Processing (`Phase 12.5`):** Live Tanzania mobile money/card gateway integration and HMAC webhook processing are pending.
4. **Cloud Object Storage & Image Licensing (`Phase 12.6 & Launch`):** Cloudflare R2 media pipeline and commercial rights clearance for reference jersey/crest imagery are pending.

---

## Documentation Index

- **Architecture:** [Monorepo & ADRs](docs/architecture/monorepo.md) · [Dependency Boundaries](docs/architecture/dependency-boundaries.md) · [Domain Packages](docs/architecture/domain-packages.md) · [Development Persistence](docs/architecture/development-persistence.md)
- **Developer Guides:** [Getting Started](docs/development/getting-started.md) · [Environment Variables](docs/development/environment-variables.md) · [Testing Guide](docs/development/testing.md) · [CI & Branch Protection](docs/development/ci.md) · [Migration Guide](docs/development/migration-guide.md)
- **Audit & Implementation Evidence:** [Repository Audit (`docs/audit/`)](docs/audit/01-executive-summary.md) · [Remediation Backlog](docs/audit/12-remediation-backlog.md) · [Phase 12.0 Implementation Report](docs/implementation/phase-12.0-report.md)
