# Backend Getting Started (`@jerseytz/api`)

This guide walks through starting the JerseyTZ NestJS 12 backend locally alongside PostgreSQL 16, Redis 7, the customer storefront, and the administrative workspace.

---

## 1. Prerequisites

- **Node.js `22` LTS** (`>=22.18.0`, `.nvmrc` = `22`)
- **`pnpm@12.23.0`** (`corepack enable` or `npm install -g pnpm@12.23.0`)
- **Docker Desktop / Docker Engine** (recommended for local PostgreSQL 16 + Redis 7 via `docker compose`), **or** local Homebrew/system `postgresql@16` (`127.0.0.1:5432`) and `redis` (`127.0.0.1:6379`).

---

## 2. Quick Start (5 Steps)

```bash
# 1. Install deterministic workspace dependencies
pnpm install --frozen-lockfile

# 2. Copy local environment templates (safe development defaults)
cp .env.example .env.local
cp apps/api/.env.example apps/api/.env
cp apps/storefront/.env.example apps/storefront/.env.local
cp apps/admin/.env.example apps/admin/.env.local

# 3. Start PostgreSQL 16 and Redis 7 containers
pnpm infra:up

# 4. Generate Prisma client, apply SQL migrations, and run idempotent baseline seed
pnpm db:generate
pnpm db:migrate
pnpm db:seed

# 5. Start API (:3002), Storefront (:3000), and Admin preview (:3001) concurrently
pnpm dev
```

To run only the NestJS API in watch mode:

```bash
pnpm dev:api
```

To run only the two Next.js frontend applications without `@jerseytz/api`:

```bash
pnpm dev:frontend
```

---

## 3. Local Service URLs

| Service                         | Local URL                                   | Purpose                                                               |
| ------------------------------- | ------------------------------------------- | --------------------------------------------------------------------- |
| Customer Storefront             | `http://127.0.0.1:3000`                     | `@jerseytz/storefront` Next.js 16 App Router                          |
| Administrative Workspace        | `http://127.0.0.1:3001/admin`               | `@jerseytz/admin` Next.js 16 local preview (`JERSEYTZ_ADMIN_PREVIEW`) |
| Backend API Base                | `http://127.0.0.1:3002/api/v1`              | `@jerseytz/api` versioned REST prefix                                 |
| Swagger / OpenAPI UI            | `http://127.0.0.1:3002/docs`                | Interactive OpenAPI 3.0 documentation (enabled in `development`)      |
| Raw OpenAPI JSON                | `http://127.0.0.1:3002/docs-json`           | Live OpenAPI JSON document                                            |
| Health Overview                 | `http://127.0.0.1:3002/api/v1/health`       | Service version, stage, uptime, and correlation metadata              |
| Liveness Probe                  | `http://127.0.0.1:3002/api/v1/health/live`  | Fast process liveness check (`200 OK`)                                |
| Readiness Probe (DB + Redis)    | `http://127.0.0.1:3002/api/v1/health/ready` | Live PostgreSQL `SELECT 1` + Redis `PING` (`200` or `503`)            |
| Sanitized System Runtime Status | `http://127.0.0.1:3002/api/v1/system/info`  | API version, `Africa/Dar_es_Salaam`, `TZS`, and non-secret features   |

---

## 4. Verifying Your Local Stack

Once `pnpm dev:api` (or `pnpm dev`) is running, verify readiness from a terminal:

```bash
curl -s http://127.0.0.1:3002/api/v1/health/ready | jq
```

Expected `HTTP 200` response:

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

If either PostgreSQL or Redis is unreachable, `/api/v1/health/ready` returns `HTTP 503` while `/api/v1/health/live` continues returning `HTTP 200`.

---

## 5. Production Startup Safety Checks

`@jerseytz/api` validates all environment variables via Zod (`apps/api/src/config/env.schema.ts`) **before** opening a listening socket. In `APP_STAGE=staging` or `APP_STAGE=production`, startup immediately aborts unless:

- `JERSEYTZ_ADMIN_PREVIEW` is unset / `0`
- `JERSEYTZ_SIMULATE_PAYMENTS` is unset / `false`
- `CORS_ALLOWED_ORIGINS` contains explicit HTTPS origins (never `*`)
- `DATABASE_URL` does not contain `jerseytz_dev_only` credentials
