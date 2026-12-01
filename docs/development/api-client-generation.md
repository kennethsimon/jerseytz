# OpenAPI Specification & Typed Client Generation

JerseyTZ eliminates manual API type duplication between `@jerseytz/api`, `@jerseytz/storefront`, and `@jerseytz/admin` through an automated OpenAPI 3.0 contract pipeline.

---

## 1. Pipeline Overview

```text
NestJS Controllers & DTOs (apps/api/src/**)
        │
        ▼  pnpm api:openapi
Committed OpenAPI Artifact (apps/api/openapi.json)
        │
        ▼  pnpm api:client:generate
Generated TypeScript Schema (packages/api-client/src/generated/openapi.d.ts)
        │
        ▼  Exported via @jerseytz/api-client & @jerseytz/api-client/server
Storefront (apps/storefront/lib/api-client.ts) & Admin (apps/admin/lib/api-client.ts)
```

---

## 2. Commands

| Command                    | Description                                                                                                                                                                       |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm api:openapi`         | Bootstraps `AppModule` in dry-run contract mode (`createApplication(..., { dryRun: true })`) and writes `apps/api/openapi.json` without needing a live PostgreSQL or Redis server |
| `pnpm api:client:generate` | Runs `openapi-typescript` against `apps/api/openapi.json` to emit `packages/api-client/src/generated/openapi.d.ts`                                                                |
| `pnpm api:client:check`    | Regenerates `apps/api/openapi.json`, runs `openapi-typescript`, and exits non-zero if committed types drift                                                                       |

---

## 3. Workflow When Adding or Changing Endpoints

Whenever you add or modify a NestJS controller, route decorator, `@ApiProperty` DTO, or status code in `apps/api`:

1. Annotate request/response DTOs explicitly with `@nestjs/swagger` decorators (`@ApiProperty`, `@ApiOkResponse`, `@ApiOperation`, `@ApiTags`).
2. Regenerate both the OpenAPI spec and the TypeScript client:
   ```bash
   pnpm api:openapi
   pnpm api:client:generate
   pnpm format
   ```
3. Verify zero drift:
   ```bash
   pnpm api:client:check
   ```
4. Commit `apps/api/openapi.json` and `packages/api-client/src/generated/openapi.d.ts` in the same commit/PR as your controller change. CI (`backend-integration-and-contracts`) runs `pnpm api:client:check` and blocks merges if either generated artifact is stale.

---

## 4. Ownership Rules

- **Never hand-edit `apps/api/openapi.json` or `packages/api-client/src/generated/openapi.d.ts`.** Any manual edits will be overwritten on the next `pnpm api:client:generate`.
- **Browser vs. Server entrypoints:**
  - Client Components import from `@jerseytz/api-client` (uses `NEXT_PUBLIC_API_BASE_URL` and propagates `X-Request-Id`).
  - Next.js Server Components, Route Handlers, and Server Actions import `createServerJerseyTzApiClient` from `@jerseytz/api-client/server` (prefers private `INTERNAL_API_BASE_URL` and sets `cache: 'no-store'` by default).
