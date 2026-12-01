# Frontend-to-Backend API Integration Strategy

## 1. `@jerseytz/api-client` Architecture (`packages/api-client`)

`@jerseytz/api-client` is generated directly from `@jerseytz/api`'s OpenAPI specification (`apps/api/openapi.json` → `packages/api-client/src/generated/openapi.d.ts`) using `openapi-typescript` and `openapi-fetch`.

### Entrypoint Separation

1. **`@jerseytz/api-client` (`src/index.ts` — Browser & Isomorphic Safe):**
   - Exports `createJerseyTzApiClient`, `JerseyTzApiError`, `toJerseyTzApiError`, and generated schema types (`paths`, `components`, `SystemInfoEnvelope`, `HealthSummaryResponse`, `ApiErrorResponse`).
   - Enforces request timeouts (`AbortSignal.timeout`, default `10s`) merged with caller `AbortController` signals.
   - Propagates `X-Request-Id` correlation headers.
   - **Never** embeds server-only credentials or fake auth headers, and **never** automatically retries unsafe mutating requests (`POST`, `PUT`, `PATCH`, `DELETE`).
2. **`@jerseytz/api-client/server` (`src/server.ts` — Server-Only Configuration):**
   - Blocked from `'use client'` imports by `scripts/check-boundaries.mjs`.
   - Resolves `JERSEYTZ_API_URL || NEXT_PUBLIC_API_URL || 'http://127.0.0.1:3002'`.
   - Prepares explicit `forwardedCookieHeader` support for Phase 12.2+ `jtz_cust_sid` and `jtz_staff_sid` server-side cookie forwarding.
   - Provides `probeBackendReadiness()`, which returns `connected: true` **only** when a live `GET /api/v1/health/ready` probe returns `HTTP 200`.

---

## 2. Phase 12.1 Frontend Integration Status

Both Next.js 16 applications now depend on `@jerseytz/api-client` (`workspace:*`, configured in `transpilePackages`):

- Storefront server adapter: [`apps/storefront/lib/api-client.ts`](../../apps/storefront/lib/api-client.ts)
- Admin server adapter: [`apps/admin/lib/api-client.ts`](../../apps/admin/lib/api-client.ts)

### Preserved Behaviour in Phase 12.1

- **Storefront (`@jerseytz/storefront`):** All `23` customer-facing pages, designs, catalogue fixtures, and local development synchronization remain 100% intact. No customer-facing pages were switched to empty backend tables or cluttered with developer diagnostics.
- **Admin (`@jerseytz/admin`):** All `123` administrative pages and `37` domain/RBAC tests remain 100% intact. No fabricated "Backend Connected" badges were added, and production builds remain strictly fail-closed (`HTTP 404`) until Staff IAM lands in Phase 12.2.

---

## 3. Step-by-Step Domain Cutover Protocol (Phases 12.2–12.8)

To migrate each domain cleanly from `Next.js → @jerseytz/dev-persistence` to `Next.js → @jerseytz/api-client → @jerseytz/api → PostgreSQL` without dual-write corruption or silent fallback bugs:

1. **Schema Migration:** Add Prisma models, constraints, and SQL migration in `apps/api/prisma/` for the target domain.
2. **Backend Domain Service & Controllers:** Port verified business rules (`@jerseytz/domain` + transactional SQL rules) into `apps/api/src/modules/<domain>/`.
3. **Backend Unit, DB Integration & RBAC E2E Tests:** Prove happy paths, concurrency/rollbacks, validation, and `401`/`403` guards against real PostgreSQL & Redis.
4. **Regenerate Contracts:** Run `pnpm api:openapi && pnpm api:client:generate` (`pnpm api:client:check` enforces zero drift in CI).
5. **Swap Frontend Adapter:** Replace the domain's server reader/route adapter in `apps/storefront/lib/` and `apps/admin/lib/` with typed `@jerseytz/api-client` calls (`next: { tags: [...] }` for cache invalidation).
6. **No Silent Production Fallback to Dev Data:** If an authoritative backend API call fails in staging or production, surface a clean error boundary or `503` — **never** fall back to static seed or `.dev-data/*.json` files.
7. **Retire Obsolete JSON Repository:** Once both Storefront and Admin cut over for that domain and Playwright E2E passes, remove that domain's transitional JSON file reader from `@jerseytz/dev-persistence`.
