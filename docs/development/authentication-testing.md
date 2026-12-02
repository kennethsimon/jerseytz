# Authentication, MFA & RBAC Testing Guide

## 1. Automated Test Commands

```bash
# 1. Cryptography, identifier normalization, password policy & RBAC unit tests
pnpm test:api

# 2. Real PostgreSQL 16 + Redis concurrency, CHECK constraint & Serializable lock tests
pnpm test:api:integration

# 3. Full NestJS HTTP E2E + CLI Bootstrap + Explicit Multi-Actor RBAC Regression Matrix
pnpm test:api:e2e

# 4. Playwright Browser E2E (Customer Storefront + Admin Staff Login, MFA, Invitations & RBAC)
pnpm test:e2e
```

---

## 2. Ephemeral Infrastructure & Dev Sandbox Outbox

- **Zero mock databases:** `test:api:integration`, `test:api:e2e`, and `test:e2e` run real Prisma migrations against isolated PostgreSQL 16 schemas/clusters (`startIsolatedTestPostgres`) and isolated Redis keyspaces (`startIsolatedTestRedis`).
- **Dev Auth Outbox (`/api/v1/dev/testing/outbox`):**
  - Enabled **only** when `ENABLE_DEV_AUTH_SANDBOX=true` in `development`/`test` stages (`env.schema.ts` rejects startup if enabled in `staging` or `production`).
  - Excluded from OpenAPI (`@ApiExcludeController()`).
  - Allows automated E2E tests to read generated 6-digit OTPs and raw staff invitation tokens without weakening production randomness or returning secrets in public API responses.
