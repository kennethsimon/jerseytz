# Monorepo Architecture & Architecture Decision Records (ADRs)

## 1. Current Workspace Topology (Phase 12.0 — Operational)

JerseyTZ uses a single `pnpm` workspace monorepo managed from the repository root (`pnpm-workspace.yaml`):

```text
jerseytz/
├── apps/
│   ├── storefront/          # @jerseytz/storefront (Next.js 16.4.6 App Router)
│   └── admin/               # @jerseytz/admin (Next.js 16.4.6 App Router)
├── packages/
│   ├── contracts/           # @jerseytz/contracts (DTOs, enums, runtime payload validators)
│   ├── domain/              # @jerseytz/domain (pure business rules, TZS math, TZ geography)
│   ├── config/              # @jerseytz/config (environment safety, HTTP security headers, CSRF origin check)
│   └── dev-persistence/     # @jerseytz/dev-persistence (server-only local JSON repositories for dev/test)
├── infra/                   # Reserved for Phase 12.1 Docker Compose (PostgreSQL 16, Redis 7)
├── scripts/                 # Dev runner, boundary checker, legacy data migration tool
└── tests/e2e/               # Cross-application Playwright E2E, responsive & accessibility suites
```

## 2. Target Production Topology (Phases 12.1–12.10 — Proposed)

_Status: Planned architecture for Phases 12.1+. Not yet operational in Phase 12.0._

```text
Next.js Storefront (apps/storefront)
        ↓
NestJS REST API (apps/api)
        ↑
Next.js Admin (apps/admin)

NestJS → PostgreSQL 16 (Prisma ORM + explicit SQL locking for stock reservations)
NestJS → Redis 7 / BullMQ (rate limiting, session revocation, background workers)
NestJS → Cloudflare R2 (object storage for product/CMS media & exports)
NestJS → Payment provider (Selcom / Snippe / AzamPay mobile money & card webhooks)
NestJS → Notification providers (Tanzania SMS & transactional email)
```

### Why a Modular Monolith Instead of Microservices

JerseyTZ will implement `apps/api` as a **NestJS modular monolith** rather than distributed microservices for five concrete engineering reasons:

1. **ACID Transactional Integrity:** Checkout requires atomic coordination across catalogue pricing, flash-sale eligibility, discount redemption caps, per-location inventory reservation, personalization job creation, and order creation inside a single PostgreSQL transaction (`SELECT ... FOR UPDATE`). Distributed sagas across microservices introduce partial-failure and overselling risks without business justification at national retail scale.
2. **Shared Domain Vocabulary:** Catalogue, inventory, orders, payments, delivery, discounts, CMS, analytics, and RBAC share well-defined TypeScript contracts (`@jerseytz/contracts`) and pure calculations (`@jerseytz/domain`).
3. **Operational Simplicity & Lower Latency:** A single stateless NestJS deployment + BullMQ worker process eliminates inter-service RPC serialization, service-mesh overhead, and multi-service deployment skew while still allowing horizontal scaling behind a load balancer.
4. **Clear Internal Module Boundaries:** NestJS domain modules (`CatalogueModule`, `InventoryModule`, `OrdersModule`, `PaymentsModule`, `IamStaffModule`, etc.) enforce logical encapsulation without network boundaries; any high-throughput background workload (webhook retries, reconciliation imports, CSV exports) can scale independently on BullMQ workers from the same codebase.
5. **Auditability:** Administrative mutations write to an immutable `audit_logs` table in the same database transaction as the state change, guaranteeing zero lost audit trails.

---

## 3. Architecture Decision Records (ADRs)

### ADR-001: `pnpm` Workspace Monorepo

- **Status:** Accepted (Implemented in Phase 12.0)
- **Context:** Prior to Phase 12.0, the storefront lived at repository root without a committed lockfile while the admin lived in `admin/` with a separate `package-lock.json` and drifting Next.js version ranges (`^16.0.0` vs `16.4.6`).
- **Decision:** Adopt `pnpm@12.23.0` workspaces (`apps/*`, `packages/*`) with a single committed `pnpm-lock.yaml`, pinned Node `22` LTS (`.nvmrc`), and unified Next.js `16.4.6` / React `19.3.1` versions.
- **Consequences:** Deterministic `pnpm install --frozen-lockfile` (`<1s` cached), zero phantom dependencies, working `pnpm audit`, and first-class `workspace:*` package linking.

### ADR-002: Strict Application Dependency Boundaries

- **Status:** Accepted (Implemented in Phase 12.0)
- **Context:** Storefront previously imported `55` modules across `19` files directly from `../../admin/lib/*`, coupling public storefront builds to internal administrative internals.
- **Decision:** Prohibit all imports between `apps/storefront` and `apps/admin`, enforce a strict acyclic package graph (`contracts <- domain`, `config`, `dev-persistence`), and verify boundaries automatically in `scripts/check-boundaries.mjs` and ESLint `no-restricted-imports`.
- **Consequences:** `0` cross-app imports remain; neither application can accidentally bundle the other's components, routes, or private fields.

### ADR-003: Framework-Independent Domain Contracts & Public/Private Separation

- **Status:** Accepted (Implemented in Phase 12.0)
- **Context:** Public storefront product/CMS projections and private administrative models (`costPrice`, supplier notes, internal order notes, staff security settings) must never conflate.
- **Decision:** `@jerseytz/contracts` contains zero framework imports (`next`, `react`, `@nestjs/*`, `@prisma/client`) and separates public DTOs (`PublicProduct`, `PublicStorefrontCms`, `PublicStoreConfiguration`, `OrderPublicView`) from administrative models (`AdminCatalogueProduct`, `GranularPermission`).
- **Consequences:** Contracts compile cleanly in browser bundles, Node scripts, Next.js RSCs, and future NestJS controllers while preventing accidental leakage of COGS or internal notes.

### ADR-004: Isolated Temporary Development Persistence (`@jerseytz/dev-persistence`)

- **Status:** Accepted (Implemented in Phase 12.0 — Transitional until Phase 12.1–12.4)
- **Context:** Until PostgreSQL and NestJS are introduced in Phase 12.1+, local development and automated cross-app synchronization tests still require deterministic file-backed repositories without cross-app imports.
- **Decision:** Encapsulate all `11` JSON file repositories inside `@jerseytz/dev-persistence`, guard its root entrypoint with `import 'server-only'`, standardize storage on `<repo-root>/.dev-data` (or `JERSEYTZ_DEV_DATA_DIR`), and keep production builds strictly fail-closed (`NODE_ENV === 'development'` checks).
- **Consequences:** Preserves 100% of existing local development workflows and `37` domain tests while making the eventual swap to `@jerseytz/api-client` in Phases 12.1–12.4 a clean adapter replacement.

### ADR-005: Future NestJS Modular Monolith (`apps/api`)

- **Status:** Proposed (Scheduled for Phase 12.1)
- **Context:** Production e-commerce requires centralized authentication, RBAC, database transactions, webhook endpoints, background jobs, and rate limiting independent of Next.js frontend rendering lifecycles.
- **Decision:** Introduce `apps/api` (NestJS 11 on Fastify/Express, port `3002`) consuming `@jerseytz/contracts`, `@jerseytz/domain`, and `@jerseytz/config`, paired with a typed `@jerseytz/api-client` workspace package.
- **Consequences:** No placeholder `apps/api` skeleton was created in Phase 12.0; Phase 12.1 will scaffold the real, tested NestJS service directly on top of the shared packages.

### ADR-006: PostgreSQL 16 as Authoritative Business Data Source

- **Status:** Proposed (Scheduled for Phase 12.1)
- **Context:** File-based `.lock` + `JSON.stringify` persistence cannot support multi-instance horizontal scaling, row-level concurrency, or relational reporting.
- **Decision:** Adopt PostgreSQL 16 via Prisma ORM (with explicit transactional locking for stock reservations, coupon redemptions, and sequential order references) as the single source of truth for all operational data.
- **Consequences:** Eliminates `.dev-data/*.json` in staging/production while preserving relational integrity and auditability.

### ADR-007: Integer Tanzanian Shilling (`TZS`) Monetary Representation

- **Status:** Accepted (Implemented in `@jerseytz/domain`)
- **Context:** Floating-point arithmetic introduces rounding drift in basket subtotals, VAT-inclusive/exclusive tax extraction, and BXGY/percentage discount allocations. Tanzanian retail operates in whole integer shillings (`TZS`).
- **Decision:** Represent all monetary amounts as safe non-negative integers in `TZS` (`MoneyTzs`), enforced via `assertSafeTzsInteger`, `multiplyTzs`, `allocateProportionalTzs`, and `calculateConfiguredTax` in `@jerseytz/domain`.
- **Consequences:** Exact shilling reconciliation across storefront bag, checkout, order snapshots, payment ledgers, refunds, and financial analytics.
