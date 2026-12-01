# Backend Testing Guide (`@jerseytz/api`)

`@jerseytz/api` uses **Vitest `5`** + **Supertest `7`** across three distinct verification tiers so pure logic stays fast while persistence, queues, rate limiting, and HTTP middleware are verified against **real PostgreSQL 16 and real Redis** instances (never mocked Prisma or mocked Redis clients).

---

## 1. Test Commands

| Command                     | Scope                                                                                                                                                                   | Backing Infrastructure                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `pnpm test:api`             | Fast unit tests (`apps/api/test/unit/*.spec.ts`)                                                                                                                        | None (in-memory)                                                                                                  |
| `pnpm test:api:integration` | Real PostgreSQL 16 + Prisma (`database.integration.spec.ts`) & Redis + BullMQ (`redis-queues.integration.spec.ts`)                                                      | Uses `TEST_DATABASE_URL` / `TEST_REDIS_URL` if set, or auto-spawns isolated local ephemeral PostgreSQL 16 + Redis |
| `pnpm test:api:e2e`         | Full HTTP pipeline (`api.e2e.spec.ts`): Supertest, `@jerseytz/api-client`, Helmet, CORS, Redis `429` throttling, `/docs` production gating, readiness `503` degradation | Uses `TEST_DATABASE_URL` / `TEST_REDIS_URL` if set, or auto-spawns isolated local ephemeral PostgreSQL 16 + Redis |
| `pnpm test:api:all`         | Runs `test:api` + `test:api:integration` + `test:api:e2e` sequentially                                                                                                  | Ephemeral or CI PostgreSQL 16 + Redis                                                                             |

---

## 2. How Test Isolation Works

### In GitHub Actions CI (`TEST_DATABASE_URL` & `TEST_REDIS_URL` Provided)

- `.github/workflows/ci.yml` provisions `postgres:16.8-alpine` and `redis:7.4-alpine` service containers.
- [`apps/api/test/helpers/ephemeral-postgres.ts`](../../apps/api/test/helpers/ephemeral-postgres.ts) creates a **unique PostgreSQL schema per test suite** (`?schema=test_<uuid>`), runs `prisma migrate deploy` against that isolated schema, and executes `DROP SCHEMA IF EXISTS "..." CASCADE` on teardown.
- [`apps/api/test/helpers/ephemeral-redis.ts`](../../apps/api/test/helpers/ephemeral-redis.ts) allocates a dedicated Redis logical DB index (`1..15`) and calls `FLUSHDB` before and after the suite, while BullMQ queues receive unique per-test prefixes.

### In Local Development (Zero-Config Ephemeral Mode)

- If `TEST_DATABASE_URL` is unset, `ephemeral-postgres.ts` initializes a temporary PostgreSQL 16 cluster in `os.tmpdir()` via `initdb` + `pg_ctl` on an OS-assigned localhost port, applies migrations, runs the tests, and deletes the cluster directory in `afterAll`.
- If `TEST_REDIS_URL` is unset, `ephemeral-redis.ts` launches a temporary `redis-server` daemon (`--save "" --appendonly no`) on an ephemeral `127.0.0.1` port and terminates it cleanly on teardown.
- To run integration/E2E tests against your `docker compose` containers instead, pass `TEST_DATABASE_URL` and `TEST_REDIS_URL`:
  ```bash
  TEST_DATABASE_URL="postgresql://jerseytz:jerseytz_dev_only@127.0.0.1:5432/jerseytz?schema=public" \
  TEST_REDIS_URL="redis://127.0.0.1:6379" \
  pnpm test:api:integration
  ```

---

## 3. What Each Suite Verifies

1. **Unit (`apps/api/test/unit/`):**
   - `env.schema.spec.ts`: Valid dev config, missing `DATABASE_URL`/`REDIS_URL`, invalid ports, and fatal rejection of `JERSEYTZ_ADMIN_PREVIEW=1`, `JERSEYTZ_SIMULATE_PAYMENTS=true`, wildcard `*` CORS, and `jerseytz_dev_only` DB passwords in `production`/`staging`.
   - `request-id.spec.ts`: Acceptance of safe correlation IDs and regeneration when headers contain CRLF log-injection payloads, spaces, or oversized strings.
   - `pagination-and-errors.spec.ts`: Strict `ValidationPipe` rejection (`whitelist` + `forbidNonWhitelisted`), `OffsetPaginationQueryDto` bounds, and `classifyPrismaError()` mapping (`P2002` → `409`, `P2025` → `404`) without leaking SQL or table metadata.
2. **Integration (`apps/api/test/integration/`):**
   - `database.integration.spec.ts`: Real `prisma migrate deploy`, `SystemMetadata` CRUD, idempotent `seedSystemMetadata` + production seed block, atomic `executeTransaction` rollback on failure, and `P2002` unique constraint classification.
   - `redis-queues.integration.spec.ts`: Real Redis `PING`/TTL, sliding-window `RedisThrottlerStorage` increment/TTL expiry, BullMQ `system-verification` job enqueue + `SystemVerificationProcessor` completion, and failed-job retry/error recording.
3. **HTTP E2E (`apps/api/test/e2e/api.e2e.spec.ts`):**
   - `/api/v1/health`, `/api/v1/health/live`, `/api/v1/health/ready`, and `/api/v1/system/info` schema & header checks (`X-Request-Id`, Helmet `X-Content-Type-Options: nosniff`, CORS allowlist vs untrusted origin blocking).
   - Live HTTP round-trip using `@jerseytz/api-client` (`createJerseyTzApiClient`).
   - Unknown route `404` `ApiErrorEnvelope`, Redis-backed `429 RATE_LIMIT_EXCEEDED` with `Retry-After`, `/docs` enabled in development (`200`) vs disabled in production (`404` + `Strict-Transport-Security`), and `503` readiness degradation when Redis goes offline.
