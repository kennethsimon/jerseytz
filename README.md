# JerseyTZ

Premium football jersey e-commerce platform and operational control plane targeting the Tanzanian market (`TZS`, integer shillings).

---

## Architecture Overview

JerseyTZ is organized as a **TypeScript `pnpm` workspace monorepo** separating the production NestJS modular-monolith API, customer-facing storefront, administrative operations platform, generated OpenAPI client, shared domain contracts, pure business rules, runtime configuration, and temporary local frontend development persistence.

```text
jerseytz/
├── apps/
│   ├── api/                 # @jerseytz/api — NestJS 12 REST API, Prisma 6, Redis 7, BullMQ & OpenAPI (:3002)
│   ├── storefront/          # @jerseytz/storefront — Customer-facing Next.js 16 App Router storefront (:3000)
│   └── admin/               # @jerseytz/admin — Staff operational Next.js 16 App Router platform (:3001)
├── packages/
│   ├── api-client/          # @jerseytz/api-client — Generated OpenAPI 3.0 TypeScript client (browser & server)
│   ├── contracts/           # @jerseytz/contracts — Public vs private DTOs, enums & runtime validators
│   ├── domain/              # @jerseytz/domain — Pure TZS money, TZ geography, personalization & order rules
│   ├── config/              # @jerseytz/config — Environment validation, security headers & same-origin guards
│   └── dev-persistence/     # @jerseytz/dev-persistence — Server-only local JSON persistence (frontend dev/test)
├── infra/                   # Local Docker Compose documentation & infrastructure reference
├── docker-compose.yml       # PostgreSQL 16.8, Redis 7.4 & optional tools profile (Adminer, Redis Commander, Mailpit)
├── scripts/                 # Workspace orchestration, boundary checks & legacy data migration utilities
├── tests/e2e/               # Playwright browser, responsive, WCAG AA accessibility & fail-closed suites
└── docs/                    # Architecture ADRs, developer guides, repository audit & implementation reports
```

### Runtime Architecture

```text
Next.js Storefront (apps/storefront)
        ↓  HTTPS / @jerseytz/api-client + @jerseytz/contracts
NestJS 12 Modular Monolith API (apps/api — /api/v1)
        ↑  HTTPS / @jerseytz/api-client + Staff IAM (Phase 12.2+)
Next.js Admin (apps/admin)

NestJS → PostgreSQL 16 (Prisma 6 ACID transactions & schema migrations)
NestJS → Redis 7 / BullMQ 6 (distributed sliding-window rate limiting, readiness & async queues)
NestJS → Cloudflare R2 + CDN (Phase 12.6+ signed uploads & cleared commercial imagery)
NestJS → Tanzania Payment Gateway (Phase 12.5+ M-Pesa, Mixx by Yas, Airtel Money, HaloPesa, Cards)
```

---

## Technology Stack

- **Runtime & Package Manager:** Node.js `>=22.18.0` LTS (`.nvmrc` pinned to `22`) · `pnpm@12.23.0`
- **Backend API (`@jerseytz/api`):** NestJS `12.6` · Prisma `6.19` · PostgreSQL `16` · Redis `7.4` (`ioredis` `5.11`) · BullMQ `6.7` · `nestjs-pino` (`pino` `10`) · Helmet `8` · Zod `4` · `@nestjs/swagger` + `@nestjs/terminus`
- **Frontend Applications:** Next.js `16.4.6` (App Router, Turbopack) · React `19.3.1` · `@jerseytz/api-client` (`openapi-typescript` `7` + `openapi-fetch` `0.17`) · TypeScript `5.9.3` (`strict: true`)
- **Quality & Verification:** ESLint `9` (Flat Config) · Prettier `3` · Vitest `5` · Supertest `7` · Node `node:test` · Playwright `1.65` + `@axe-core/playwright`
- **CI & Containers:** GitHub Actions (`.github/workflows/ci.yml`) · Multi-stage non-root `apps/api/Dockerfile` · `docker-compose.yml`

---

## Quick Start

1. Install **Node.js 22 LTS** (`nvm use` at repository root), **`pnpm@12.23.0`**, and **Docker** (or local PostgreSQL 16 + Redis 7).
2. Install deterministic workspace dependencies:

```bash
pnpm install --frozen-lockfile
```

3. Copy local environment templates:

```bash
cp .env.example .env.local
cp apps/api/.env.example apps/api/.env
cp apps/storefront/.env.example apps/storefront/.env.local
cp apps/admin/.env.example apps/admin/.env.local
```

4. Start PostgreSQL 16 and Redis 7, run Prisma migrations, and seed system metadata:

```bash
pnpm infra:up
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

5. Start `@jerseytz/api` (`:3002`), `@jerseytz/storefront` (`:3000`), and `@jerseytz/admin` preview (`:3001/admin`):

```bash
pnpm dev
```

---

## Workspace Commands

### Infrastructure & Database

| Command                  | Description                                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------- |
| `pnpm infra:up`          | Starts PostgreSQL 16 (`127.0.0.1:5432`) and Redis 7 (`127.0.0.1:6379`) via Docker Compose     |
| `pnpm infra:up:tools`    | Starts core services plus Adminer (`:8080`), Redis Commander (`:8081`), and Mailpit (`:8025`) |
| `pnpm infra:down`        | Stops local Docker Compose services (preserves named volumes)                                 |
| `pnpm infra:status`      | Displays container health and port mappings                                                   |
| `pnpm infra:logs`        | Tails local container logs                                                                    |
| `pnpm db:generate`       | Generates the typed Prisma Client (`apps/api/prisma/schema.prisma`)                           |
| `pnpm db:validate`       | Validates the Prisma schema                                                                   |
| `pnpm db:migrate`        | Runs interactive development migrations (`prisma migrate dev`)                                |
| `pnpm db:migrate:deploy` | Applies committed migrations non-interactively (`prisma migrate deploy`)                      |
| `pnpm db:status`         | Reports Prisma migration status                                                               |
| `pnpm db:seed`           | Runs idempotent baseline metadata seed (guarded against `production`)                         |
| `pnpm db:studio`         | Opens Prisma Studio against the local database                                                |
| `pnpm db:reset:dev-only` | Resets local `127.0.0.1` dev database (requires `JERSEYTZ_CONFIRM_DEV_DB_RESET=1`)            |

### Development & API Contracts

| Command                    | Description                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------- |
| `pnpm dev`                 | Starts `@jerseytz/api` (`:3002`), `@jerseytz/storefront` (`:3000`), and `@jerseytz/admin` (`:3001`) |
| `pnpm dev:frontend`        | Starts only `@jerseytz/storefront` and `@jerseytz/admin` preview                                    |
| `pnpm dev:api`             | Starts only `@jerseytz/api` in watch mode on port `3002`                                            |
| `pnpm dev:storefront`      | Starts only `@jerseytz/storefront` on port `3000`                                                   |
| `pnpm dev:admin`           | Starts only `@jerseytz/admin` local preview (`JERSEYTZ_ADMIN_PREVIEW=1`) on port `3001`             |
| `pnpm api:openapi`         | Generates `apps/api/openapi.json` directly from NestJS decorators                                   |
| `pnpm api:client:generate` | Generates `packages/api-client/src/generated/openapi.d.ts` from `apps/api/openapi.json`             |
| `pnpm api:client:check`    | Verifies zero drift between NestJS controllers, `openapi.json`, and `@jerseytz/api-client`          |

### Quality Gates, Testing & Production Builds

| Command                     | Description                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `pnpm check`                | Runs boundary checks, ESLint, typecheck, unit/domain tests, OpenAPI drift check, and all 3 prod builds           |
| `pnpm check:boundaries`     | Enforces zero cross-app imports, zero `as unknown` casts, and strict package dependency DAG                      |
| `pnpm lint`                 | Runs workspace boundary verification and ESLint 9 across all apps, packages, scripts, and tests                  |
| `pnpm format:check`         | Verifies Prettier formatting across packages, backend, configs, workflows, scripts, and tests                    |
| `pnpm typecheck`            | Runs `tsc --noEmit` / `next typegen` across all 5 packages and 3 applications                                    |
| `pnpm test`                 | Runs shared-package, `@jerseytz/api-client`, `@jerseytz/api` unit, storefront, and admin domain suites           |
| `pnpm test:api`             | Runs `@jerseytz/api` unit tests                                                                                  |
| `pnpm test:api:integration` | Runs real PostgreSQL 16 + Prisma and real Redis + BullMQ integration suites                                      |
| `pnpm test:api:e2e`         | Runs `@jerseytz/api` HTTP E2E, security header, rate-limit, readiness, and live `@jerseytz/api-client` suites    |
| `pnpm test:e2e`             | Runs Playwright browser, responsive, WCAG AA accessibility, dev sync, and prod fail-closed suites                |
| `pnpm build`                | Builds shared packages and production bundles for `@jerseytz/api`, `@jerseytz/storefront`, and `@jerseytz/admin` |
| `pnpm build:api`            | Builds `@jerseytz/api` (`apps/api/dist/main.js`)                                                                 |
| `pnpm start:api`            | Starts compiled `@jerseytz/api` production bundle (`node dist/main.js`)                                          |

---

## Application Ports

| Service                            | Default Local Port | Playwright E2E Port | Notes                                                                  |
| ---------------------------------- | :----------------: | :-----------------: | ---------------------------------------------------------------------- |
| `@jerseytz/storefront` (dev)       |       `3000`       |       `3100`        | Reads published local state from `.dev-data/` until Phases 12.3–12.8   |
| `@jerseytz/admin` (dev preview)    |       `3001`       |       `3101`        | Requires `NODE_ENV=development` + `JERSEYTZ_ADMIN_PREVIEW=1`           |
| `@jerseytz/api` (NestJS REST API)  |       `3002`       |          —          | `/api/v1/*`, `/api/v1/health/ready`, and `/docs` (dev/test only)       |
| PostgreSQL 16                      |       `5432`       |          —          | Bound strictly to `127.0.0.1:5432`                                     |
| Redis 7                            |       `6379`       |          —          | Bound strictly to `127.0.0.1:6379` (`noeviction`)                      |
| `@jerseytz/storefront` (prod test) |         —          |       `3102`        | Used by Playwright `storefront-prod-smoke` & `prod-fail-closed`        |
| `@jerseytz/admin` (prod test)      |         —          |       `3103`        | Verifies `/admin` and `/admin-api/*` fail closed (`404`) in production |

---

## Current Capabilities vs. Upcoming Phases (Phases 12.2–12.10)

Phase 12.1 establishes the operational NestJS 12 backend, PostgreSQL 16 + Prisma migration workflow, Redis 7 rate-limiting & BullMQ worker pipeline, structured Pino observability, `/api/v1/health/*` & `/api/v1/system/info` endpoints, OpenAPI specification, and `@jerseytz/api-client`. The following capabilities remain scheduled for subsequent phases and are **not yet implemented**:

1. **Staff & Customer Authentication (`Phases 12.2 & 12.4`):** Argon2id credentials, TOTP MFA, OTP verification, `HttpOnly` sessions, and granular RBAC guards.
2. **Domain Persistence & Business APIs (`Phases 12.3–12.9`):** Catalogue, inventory reservations, orders, fulfillment, personalization, returns, CMS, analytics, and settings Prisma tables and REST modules (frontends continue using `@jerseytz/dev-persistence` in local dev and fail closed in production until each module is cut over).
3. **Real Payment Processing & Cloud Media (`Phases 12.5 & 12.6`):** Live Tanzania mobile money/card gateway webhooks and Cloudflare R2 signed uploads + commercial image rights clearance.

---

## Documentation Index

- **Backend Architecture:** [Backend Architecture](docs/architecture/backend-architecture.md) · [Database Conventions](docs/architecture/database-conventions.md) · [API Conventions](docs/architecture/api-conventions.md) · [Security Foundation](docs/architecture/security-foundation.md) · [Background Jobs](docs/architecture/background-jobs.md) · [Observability](docs/architecture/observability.md) · [Frontend API Integration](docs/architecture/frontend-api-integration.md)
- **Monorepo & Domain Architecture:** [Monorepo & ADRs](docs/architecture/monorepo.md) · [Dependency Boundaries](docs/architecture/dependency-boundaries.md) · [Domain Packages](docs/architecture/domain-packages.md) · [Development Persistence](docs/architecture/development-persistence.md)
- **Developer Guides:** [Backend Getting Started](docs/development/backend-getting-started.md) · [Database Migrations](docs/development/database-migrations.md) · [Docker Infrastructure](docs/development/docker-infrastructure.md) · [API Client Generation](docs/development/api-client-generation.md) · [Backend Testing](docs/development/backend-testing.md) · [Frontend Getting Started](docs/development/getting-started.md) · [Environment Variables](docs/development/environment-variables.md) · [Frontend & E2E Testing](docs/development/testing.md) · [CI & Branch Protection](docs/development/ci.md) · [Migration Guide](docs/development/migration-guide.md)
- **Audit & Implementation Reports:** [Repository Audit (`docs/audit/`)](docs/audit/01-executive-summary.md) · [Phase 12.0 Report](docs/implementation/phase-12.0-report.md) · [Phase 12.1 Report](docs/implementation/phase-12.1-report.md)
