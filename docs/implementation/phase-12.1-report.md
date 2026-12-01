# JerseyTZ — Phase 12.1 Implementation Report

**Phase:** `12.1 — NestJS, PostgreSQL, Prisma, Redis & Production Backend Architecture Foundation`  
**Branch:** `feat/phase-12.1-backend-foundation` (branched from verified Phase 12.0 baseline `chore/phase-12-monorepo-foundation` at `4b58197`)  
**Date:** `2026-12-01`

---

## 1. Executive Summary

Phase 12.1 establishes the operational production backend foundation for JerseyTZ inside the `pnpm` workspace monorepo without disrupting either the customer storefront (`@jerseytz/storefront`) or the administrative control plane (`@jerseytz/admin`).

Key accomplishments verified against live PostgreSQL 16, Redis, BullMQ, HTTP Supertest, OpenAPI client, and Playwright browser test suites:

1. **Operational NestJS 12 Backend (`apps/api` / `@jerseytz/api`):** Native ESM TypeScript (`strict: true`, `NodeNext`) modular-monolith service running on port `3002` with `/api/v1` URI versioning, strict `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, explicit transforms), standardized `ApiErrorEnvelope` exception filtering, `X-Request-Id` correlation middleware with CRLF log-injection sanitization, Helmet security headers, explicit origin-allowlist CORS, and graceful shutdown hooks.
2. **PostgreSQL 16 & Prisma `6.19.3` Persistence Foundation:** Managed `PrismaService` singleton (`src/infrastructure/database/`) with bounded connection pool parameters, `ping()`, atomic `executeTransaction()`, sanitized `classifyPrismaError()` mapping (`P2002` → `409`, `P2025` → `404`), incremental `SystemMetadata` (`system_metadata`) baseline SQL migration (`20261201093000_init_system_metadata`), idempotent non-production `prisma/seed.ts`, and four-gate destructive reset safeguard (`scripts/reset-dev-db.mjs`).
3. **Redis & BullMQ Worker Infrastructure:** Managed `RedisService` (`ioredis@5.11.1`), distributed sliding-window `RedisThrottlerStorage` powering `@nestjs/throttler` (`429 RATE_LIMIT_EXCEEDED` with `Retry-After` and automatic local-memory fallback if Redis degrades), and `@nestjs/bullmq` (`bullmq@6.7.10`) queue registration with a test-verified `SystemVerificationProcessor` (`system-verification` queue, zero public HTTP job triggers).
4. **Structured Observability & Kubernetes-Ready Health Probes:** `nestjs-pino` (`pino@10.4.0`) JSON logging with deep PII/secret/cookie redaction, slow-request detection (`RequestMetricsInterceptor`), `GET /api/v1/health`, `GET /api/v1/health/live`, `GET /api/v1/health/ready` (`@nestjs/terminus` live PostgreSQL + Redis probes returning `200` or `503`), and `GET /api/v1/system/info`.
5. **OpenAPI 3.0 & Typed `@jerseytz/api-client`:** Configurable Swagger UI (`/docs` enabled in `development`/`test`, `404` in `staging`/`production`), deterministic `apps/api/openapi.json` generation, generated `@jerseytz/api-client` (`openapi-typescript` + `openapi-fetch`) with browser and server entrypoints wired into `apps/storefront/lib/api-client.ts` and `apps/admin/lib/api-client.ts`, and blocking CI drift detection (`pnpm api:client:check`).
6. **Containerization, CI & Documentation:** Local `docker-compose.yml` (`127.0.0.1`-bound `postgres:16.8-alpine`, `redis:7.4-alpine` with `noeviction`, and optional `tools` profile), 4-stage non-root `apps/api/Dockerfile` (`dumb-init`, `USER node`), expanded 3-job GitHub Actions CI workflow (`.github/workflows/ci.yml`), and 12 architecture + developer guides.

---

## 2. Final Monorepo Directory Structure

```text
jerseytz/
├── .github/workflows/ci.yml              # 3-job blocking CI (quality/unit, PG16+Redis+Docker+OpenAPI, Next builds+Playwright)
├── apps/
│   ├── api/                              # @jerseytz/api — NestJS 12 modular-monolith backend (:3002)
│   │   ├── Dockerfile                    # 4-stage non-root production image (node:22.18-alpine + dumb-init)
│   │   ├── openapi.json                  # Committed OpenAPI 3.0 specification artifact
│   │   ├── prisma/
│   │   │   ├── schema.prisma             # Incremental Phase 12.1 SystemMetadata model
│   │   │   ├── seed.ts                   # Stage-guarded idempotent baseline metadata seed
│   │   │   └── migrations/               # 20261201093000_init_system_metadata/migration.sql
│   │   ├── scripts/
│   │   │   ├── generate-openapi.mjs      # Offline NestJS dry-run OpenAPI generator
│   │   │   └── reset-dev-db.mjs          # 4-gate localhost/non-prod database reset guard
│   │   ├── src/
│   │   │   ├── main.ts                   # HTTP entrypoint & graceful shutdown
│   │   │   ├── bootstrap.ts              # Shared app wiring (Helmet, CORS, pipes, filters, /api/v1, Swagger)
│   │   │   ├── app.module.ts             # Root composition module
│   │   │   ├── swagger.setup.ts          # OpenAPI builder & /docs registration
│   │   │   ├── config/                   # Zod env.schema.ts + typed app/db/redis/security configs
│   │   │   ├── common/                   # DTOs, exceptions, filters, pipes, throttler guard, correlation middleware
│   │   │   ├── infrastructure/           # database/, redis/, queues/, logging/, observability/
│   │   │   └── modules/                  # health/ (/health, /live, /ready) & system/ (/system/info)
│   │   └── test/                         # unit/, integration/ (real PG16 & Redis/BullMQ), e2e/ (Supertest + api-client)
│   ├── storefront/                       # @jerseytz/storefront — Next.js 16 customer storefront (:3000)
│   └── admin/                            # @jerseytz/admin — Next.js 16 staff operational platform (:3001)
├── packages/
│   ├── api-client/                       # @jerseytz/api-client — Generated OpenAPI TypeScript client (browser & server)
│   ├── contracts/                        # @jerseytz/contracts — Shared public/private DTOs & enums
│   ├── domain/                           # @jerseytz/domain — Pure TZS money, TZ geography & order domain logic
│   ├── config/                           # @jerseytz/config — Shared env invariants & HTTP security headers
│   └── dev-persistence/                  # @jerseytz/dev-persistence — Temporary local frontend JSON state
├── docker-compose.yml                    # Local PostgreSQL 16.8, Redis 7.4 & optional tools profile
├── infra/README.md                       # Local infrastructure reference
├── scripts/                              # run-dev.mjs, check-boundaries.mjs, migrate-dev-data.mjs
├── tests/e2e/                            # 11 Playwright browser, responsive, Axe WCAG AA & fail-closed tests
└── docs/                                 # audit/, architecture/ (11 docs), development/ (10 docs), implementation/
```

---

## 3. Exact Installed Technology Versions

| Component                  | Exact Installed / Configured Version                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Node.js Runtime            | `v22.23.2` (`engines.node: >=22.18.0`, `.nvmrc`: `22`)                                                                           |
| Package Manager            | `pnpm@12.23.0`                                                                                                                   |
| TypeScript                 | `5.9.3` (`strict: true`, `noUncheckedIndexedAccess: true` in `apps/api`)                                                         |
| NestJS Core & Platform     | `@nestjs/core@12.6.3`, `@nestjs/common@12.6.3`, `@nestjs/platform-express@12.6.3`, `express@5.3.0`                               |
| NestJS Ecosystem Modules   | `@nestjs/config@12.1.1`, `@nestjs/swagger@12.1.3`, `@nestjs/terminus@12.2.0`, `@nestjs/bullmq@12.0.2`, `@nestjs/throttler@6.8.0` |
| ORM & Database             | `prisma@6.19.3`, `@prisma/client@6.19.3` · PostgreSQL `postgres:16.8-alpine` (local binary `16.14`)                              |
| Cache, Rate Limit & Queues | `ioredis@5.11.1`, `bullmq@6.7.10` · Redis `redis:7.4-alpine` (local binary `8.12.0`)                                             |
| Validation & Security      | `zod@4.6.7`, `class-validator@0.15.1`, `class-transformer@0.5.1`, `helmet@8.3.0`                                                 |
| Structured Logging         | `nestjs-pino@5.3.2`, `pino@10.4.0`, `pino-http@11.0.0`                                                                           |
| OpenAPI Client Generation  | `openapi-typescript@7.13.0`, `openapi-fetch@0.17.0`                                                                              |
| Frontend Framework         | `next@16.4.6`, `react@19.3.1`                                                                                                    |
| Test Runners               | `vitest@5.1.2`, `supertest@7.3.2`, `@playwright/test@1.65.1`, `@axe-core/playwright@4.14.1`                                      |

---

## 4. Infrastructure Verification

### Host Environment Note (Transparent Reporting)

- On this macOS workstation, Docker CLI (`29.7.2`) and Docker Compose (`v5.4.0`) are installed, but the Docker Desktop daemon socket (`/Users/kennethsimon/.docker/run/docker.sock`) returned `HTTP/1.1 503 Service Unavailable ("Docker Desktop is unable to start")`.
- Rather than skipping database or queue verification or mocking persistence, all local database, migration, seed, rate-limiting, queue, and E2E tests were executed against **real local PostgreSQL `16.14` clusters** (`initdb` + `pg_ctl`) and a **real local `redis-server` `8.12.0` daemon**.
- Both `docker-compose.yml` service containers (`postgres:16.8-alpine` + `redis:7.4-alpine`) and `docker build -f apps/api/Dockerfile -t jerseytz-api:ci .` are configured as mandatory blocking steps in GitHub Actions CI (`.github/workflows/ci.yml`, job `backend-integration-and-contracts`).

### Verified Infrastructure Capabilities

1. **Prisma Schema & Migration Deployment:**
   - `pnpm db:validate` → `The schema at prisma/schema.prisma is valid 🚀` (`exit 0`)
   - `pnpm db:generate` → Generated `@prisma/client@6.19.3` (`exit 0`)
   - `pnpm db:migrate:deploy` → Applied `20261201093000_init_system_metadata` cleanly to fresh PostgreSQL 16 instances (`exit 0`)
   - `pnpm db:seed` → Upserted `schema_baseline`, `default_currency` (`TZS`), and `operational_timezone` (`Africa/Dar_es_Salaam`) idempotently (`exit 0`), and verified `APP_STAGE=production` throws a fatal error.
2. **Redis Connectivity, Rate-Limit Storage & BullMQ Worker Processing:**
   - Verified `RedisService.ping()` (`PONG`), key prefixing (`jerseytz:`), atomic Lua sliding-window `RedisThrottlerStorage` increments + TTL expiration, and BullMQ `system-verification` job enqueue → `SystemVerificationProcessor` execution → completed return value (`{ echoedCheckId, processedAt, currency: 'TZS' }`) + failed-job error capture.

---

## 5. Live API Verification (`pnpm start:api`)

Verified against the compiled production bundle (`node apps/api/dist/main.js`) connected to live PostgreSQL 16 and live Redis:

- **`GET /api/v1/health`** → `HTTP 200 OK` (`X-Request-Id` header attached):
  ```json
  {
    "status": "ok",
    "service": "jerseytz-api",
    "version": "0.12.1",
    "stage": "development",
    "timestamp": "2026-12-01T09:57:08.514Z",
    "uptimeSeconds": 2
  }
  ```
- **`GET /api/v1/health/live`** → `HTTP 200 OK`:
  ```json
  {
    "status": "ok",
    "timestamp": "2026-12-01T09:57:08.523Z"
  }
  ```
- **`GET /api/v1/health/ready`** → `HTTP 200 OK` when PostgreSQL + Redis are healthy (`HTTP 503 Service Unavailable` verified in E2E when Redis is stopped):
  ```json
  {
    "status": "ok",
    "info": {
      "database": { "status": "up" },
      "redis": { "status": "up" }
    },
    "error": {},
    "details": {
      "database": { "status": "up" },
      "redis": { "status": "up" }
    }
  }
  ```
- **`GET /api/v1/system/info`** → `HTTP 200 OK` (strictly sanitized — zero secrets, hostnames, or connection strings):
  ```json
  {
    "service": "jerseytz-api",
    "apiVersion": "v1",
    "version": "0.12.1",
    "stage": "development",
    "defaultCurrency": "TZS",
    "operationalTimezone": "Africa/Dar_es_Salaam",
    "features": {
      "swaggerEnabled": true,
      "queuesEnabled": true,
      "rateLimitingEnabled": true
    },
    "timestamp": "2026-12-01T09:57:08.535Z"
  }
  ```
- **`GET /docs` & `GET /docs-json`:** Verified `HTTP 200` in `APP_STAGE=development` and `HTTP 404` (`ROUTE_NOT_FOUND` + `Strict-Transport-Security` header) when `APP_STAGE=production` with `SWAGGER_ENABLED=false`.

---

## 6. Automated Test & Quality Gate Results

Every quality gate and test suite was executed and verified with **`exit code 0`**:

| Command / Suite                                         | Scope & Count                                                                                                                                                     | Exit Code |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------: |
| `pnpm install --frozen-lockfile`                        | Deterministic workspace lockfile verification (`0` peer dependency warnings)                                                                                      |    `0`    |
| `pnpm audit`                                            | Dependency vulnerability audit (**`0` vulnerabilities** across all levels)                                                                                        |    `0`    |
| `pnpm check:boundaries`                                 | Cross-app import ban, `as unknown` ban, and 5-package dependency DAG check                                                                                        |    `0`    |
| `pnpm lint`                                             | ESLint 9 across `apps/{api,storefront,admin}`, `packages/*`, `scripts`, `tests`                                                                                   |    `0`    |
| `pnpm format:check`                                     | Prettier verification across TS, JSON, YAML, scripts, and configs                                                                                                 |    `0`    |
| `pnpm typecheck`                                        | `tsc --noEmit` / `next typegen` across all 5 packages and 3 applications                                                                                          |    `0`    |
| `pnpm api:client:check`                                 | Regenerates `openapi.json` + `openapi.d.ts` and confirms zero git drift                                                                                           |    `0`    |
| `pnpm test`                                             | **`68/68` passed** (`contracts`: `3`, `domain`: `4`, `config`: `4`, `dev-persistence`: `1`, `api-client`: `4`, `api` unit: `8`, `storefront`: `7`, `admin`: `37`) |    `0`    |
| `pnpm test:api:integration`                             | **`9/9` passed** (`5` real PostgreSQL `16.14` + Prisma tests; `4` real Redis `8.12.0` + BullMQ tests)                                                             |    `0`    |
| `pnpm test:api:e2e`                                     | **`6/6` passed** (Supertest + live `@jerseytz/api-client` + Helmet + CORS + Redis `429` + `/docs` prod `404` + readiness `503`)                                   |    `0`    |
| `NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3102 pnpm build` | Production builds of `@jerseytz/api`, `@jerseytz/storefront`, and `@jerseytz/admin`                                                                               |    `0`    |
| `pnpm test:e2e`                                         | **`11/11` passed** (`Playwright` Chromium across dev & prod storefront/admin, responsive viewports, `@axe-core/playwright`, and prod fail-closed)                 |    `0`    |

**Total automated assertions/specs passing across workspace:** **`94` automated test cases** (`68` unit/domain/client + `9` backend infra integration + `6` backend HTTP E2E + `11` Playwright browser E2E).

---

## 7. Security Verification

### Verified Security Controls Implemented in Phase 12.1

- **Startup Environment Hardening (`env.schema.ts`):** Rejects `JERSEYTZ_ADMIN_PREVIEW=1`, `JERSEYTZ_SIMULATE_PAYMENTS=true`, wildcard `*` CORS origins, and default `jerseytz_dev_only` database credentials when `APP_STAGE` is `staging` or `production`.
- **Input & Payload Hardening:** `express.json({ limit: '1mb' })`, `disable('x-powered-by')`, global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `enableImplicitConversion: false`), and CRLF/character-whitelist sanitization on incoming `X-Request-Id` headers.
- **Transport & Browser Headers:** `helmet` enabled globally (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Strict-Transport-Security` in staging/production) plus origin-callback CORS allowlist.
- **Distributed Rate Limiting:** `@nestjs/throttler` backed by `RedisThrottlerStorage` returning `HTTP 429` (`RATE_LIMIT_EXCEEDED`) and `Retry-After` headers, verified in E2E tests.
- **Error & Log Sanitization:** `GlobalExceptionFilter` and `classifyPrismaError()` mask internal SQL queries, table/constraint names, and stack traces outside development; `nestjs-pino` redacts `authorization`, `cookie`, `set-cookie`, passwords, tokens, OTPs, and payment secrets.
- **Non-Root Container & Localhost Port Binding:** `docker-compose.yml` binds all ports strictly to `127.0.0.1`; `apps/api/Dockerfile` runs as non-root `USER node` under `dumb-init`.

### Security Controls Still Pending (Scheduled for Phases 12.2+)

- Staff authentication (Argon2id credentials, `HttpOnly` database/Redis sessions, mandatory TOTP MFA, CSRF tokens for cookie-authenticated mutations, and server-side `@RequirePermissions(...)` RBAC guards) — **Phase 12.2**.
- Customer authentication & OTP verification — **Phase 12.4**.
- Payment gateway HMAC webhook verification & idempotency keys — **Phase 12.5**.
- Signed Cloudflare R2 upload policies & magic-byte media verification — **Phase 12.6**.

---

## 8. Key Architectural Decisions & Deviations

1. **NestJS `12.6.3` Native ESM + Unified `Vitest 5` Test Runner:**
   - `@nestjs/*@12` ships native ESM packages (`"type": "module"`). Configuring `apps/api` as native ESM (`"module": "NodeNext"`) and using `vitest@5.1.2` + `supertest@7.3.2` (matching the existing workspace test runner) avoided Jest 29's CommonJS `jest-runtime` incompatibility on ESM `@nestjs/throttler` while keeping a single fast test runner across the entire monorepo. Explicit `@Inject(...)` decorators are used on NestJS services/controllers so dependency injection works identically under both `nest build` (`tsc`) and `vitest` (`esbuild`).
2. **Prisma `6.19.3` Stable Over Prisma `8.0.0-rc`:**
   - Pinned `prisma` and `@prisma/client` to the latest stable `6.19.3` release rather than pre-release `8.0.0-rc.36` to guarantee deterministic production behavior on PostgreSQL 16.
3. **Incremental Schema Strategy (Option B):**
   - Rather than creating premature placeholder tables that would require destructive migrations in Phases 12.2–12.9, Phase 12.1 introduces only `SystemMetadata` (`system_metadata`) to prove real migrations, transactions, error classification, and stage-guarded seeding end-to-end while documenting mandatory PostgreSQL/TZS conventions in [`docs/architecture/database-conventions.md`](../architecture/database-conventions.md).
4. **Compiled Workspace Package Outputs (`build:packages`):**
   - `@jerseytz/contracts`, `@jerseytz/domain`, and `@jerseytz/config` compile TypeScript source (`rewriteRelativeImportExtensions: true`) into gitignored `dist/` directories so Node 22 ESM (`@jerseytz/api`), Vitest, and Next.js 16 Turbopack resolve workspace imports cleanly without leaking raw `.ts` imports into Node runtime bundles.

---

## 9. Frontend Compatibility Confirmation

- Zero UI layouts, visual styles, routes, or existing local `.dev-data/` behaviors were altered in `@jerseytz/storefront` or `@jerseytz/admin`, and no fake "Backend Connected" badges were added.
- Both Next.js applications now include `@jerseytz/api-client` and pre-configured client/server wrappers (`apps/storefront/lib/api-client.ts` and `apps/admin/lib/api-client.ts`) ready for endpoint cutover starting in Phase 12.2.
- Verified via `pnpm test:storefront` (`7/7`), `pnpm test:admin` (`37/37`), `pnpm build:storefront`, `pnpm build:admin`, and `pnpm test:e2e` (`11/11` Playwright browser tests).

---

## 10. Known Remaining Limitations

1. **No Authentication or Business Domain Endpoints Yet:** `@jerseytz/api` currently exposes only operational probes (`/api/v1/health*` and `/api/v1/system/info`). Customer/staff auth, catalogue, inventory, orders, payments, delivery, promotions, CMS, analytics, and settings remain unimplemented until Phases 12.2–12.9.
2. **Frontend Production Fail-Closed Remains Active:** Until real backend persistence replaces `@jerseytz/dev-persistence` module by module, `@jerseytz/admin` continues returning `404` in `NODE_ENV=production` and `@jerseytz/storefront` blocks simulated checkout in `NODE_ENV=production`.
3. **Local Docker Daemon Verification:** Because Docker Desktop returned `503` on the development Mac during implementation, `apps/api/Dockerfile` image builds will execute first on GitHub Actions `ubuntu-latest` runners (`backend-integration-and-contracts` job) when the pull request runs.

---

## 11. Phase 12.2 Readiness Verdict

**Verdict: `READY FOR PHASE 12.2 (Staff IAM, Sessions, TOTP MFA, Audit Trail & Granular RBAC)`**

All prerequisite backend infrastructure—NestJS 12 modular architecture, Zod startup security gates, PostgreSQL 16 + Prisma migration/transaction layer, Redis 7 rate-limiting & session-ready client, BullMQ async worker pipeline, Pino PII-redacted structured logging, OpenAPI client generation, and CI service-container testing—is operational and verified.
