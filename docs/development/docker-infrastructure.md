# Docker Compose & Backend Container Infrastructure

JerseyTZ provides two complementary container configurations:

1. [`docker-compose.yml`](../../docker-compose.yml) — Local development backing services (PostgreSQL 16, Redis 7, and optional developer inspection tools).
2. [`apps/api/Dockerfile`](../../apps/api/Dockerfile) — Multi-stage, non-root production container image for `@jerseytz/api`.

---

## 1. Local Backing Services (`docker-compose.yml`)

### Core Services (`pnpm infra:up`)

| Service    | Image                  | Host Binding     | Persistence Volume   | Key Configuration                                                 |
| ---------- | ---------------------- | ---------------- | -------------------- | ----------------------------------------------------------------- |
| `postgres` | `postgres:16.8-alpine` | `127.0.0.1:5432` | `jerseytz_pgdata`    | `TZ=UTC`, `PGTZ=UTC`, `pg_isready` healthcheck                    |
| `redis`    | `redis:7.4-alpine`     | `127.0.0.1:6379` | `jerseytz_redisdata` | `--appendonly yes`, `--maxmemory-policy noeviction` (BullMQ-safe) |

### Optional Developer Tools Profile (`pnpm infra:up:tools`)

| Service           | Image                            | Host Binding     | Purpose                                         |
| ----------------- | -------------------------------- | ---------------- | ----------------------------------------------- |
| `adminer`         | `adminer:4.8.1-standalone`       | `127.0.0.1:8080` | Lightweight web SQL client for local PostgreSQL |
| `redis-commander` | `rediscommander/redis-commander` | `127.0.0.1:8081` | Inspect Redis rate-limit keys and BullMQ queues |
| `mailpit`         | `axllent/mailpit:v1.22`          | `127.0.0.1:8025` | Local SMTP sink (`:1025`) + web inbox (`:8025`) |

All host port bindings explicitly specify `127.0.0.1` so local development databases, caches, and admin UIs are never exposed on LAN/Wi-Fi interfaces.

### Lifecycle Commands

```bash
pnpm infra:up          # Start postgres + redis in background
pnpm infra:up:tools    # Start postgres + redis + adminer + redis-commander + mailpit
pnpm infra:status      # Inspect container states and healthcheck statuses
pnpm infra:logs        # Tail container logs
pnpm infra:down        # Stop containers (preserves named data volumes)
```

To wipe local Docker volumes completely (destroys local container data):

```bash
docker compose --profile tools down -v
```

---

## 2. Production API Container (`apps/api/Dockerfile`)

`apps/api/Dockerfile` uses a 4-stage build pinned to `node:22.18-alpine` and `pnpm@12.23.0`:

1. **`base`:** Enables Corepack and activates `pnpm@12.23.0`.
2. **`deps`:** Copies workspace `package.json` manifests and `pnpm-lock.yaml`, running `pnpm install --frozen-lockfile` for deterministic layer caching.
3. **`builder`:** Compiles `@jerseytz/contracts`, `@jerseytz/domain`, `@jerseytz/config`, generates the Prisma client, builds `@jerseytz/api` (`dist/main.js`), and runs `pnpm --filter @jerseytz/api --prod deploy /opt/jerseytz-api` to strip all `devDependencies` and frontend packages.
4. **`runner`:** Minimal `node:22.18-alpine` image with `dumb-init` and `openssl`:
   - Runs strictly as non-root `USER node`
   - Uses `ENTRYPOINT ["dumb-init", "--"]` for clean PID 1 `SIGTERM` propagation to NestJS graceful shutdown hooks
   - Configures a container `HEALTHCHECK` against `/api/v1/health/live`
   - Does **not** bake `.env` secrets or run `prisma migrate deploy` during container boot

Build and verify the production image locally or in CI:

```bash
docker build -f apps/api/Dockerfile -t jerseytz-api:local .
```
