# Database Migrations & Prisma Workflow

JerseyTZ uses **PostgreSQL 16** with **Prisma `6.19.3`** (`apps/api/prisma/schema.prisma`) as its authoritative relational persistence engine.

---

## 1. Workspace Database Commands

Run all Prisma operations from the repository root:

| Command                  | Underlying Prisma Action           | When to Use                                                                |
| ------------------------ | ---------------------------------- | -------------------------------------------------------------------------- |
| `pnpm db:validate`       | `prisma validate`                  | Validate `schema.prisma` syntax and datasource configuration               |
| `pnpm db:generate`       | `prisma generate`                  | Regenerate TypeScript Prisma Client after editing `schema.prisma`          |
| `pnpm db:migrate`        | `prisma migrate dev`               | Author a new timestamped SQL migration and apply it to your local dev DB   |
| `pnpm db:migrate:deploy` | `prisma migrate deploy`            | Apply committed migrations non-interactively in CI, staging, or production |
| `pnpm db:status`         | `prisma migrate status`            | Check whether local/target database matches committed migrations           |
| `pnpm db:seed`           | `tsx prisma/seed.ts`               | Execute idempotent system metadata seeding (blocked in `production` stage) |
| `pnpm db:studio`         | `prisma studio`                    | Launch browser GUI inspector against your local development database       |
| `pnpm db:reset:dev-only` | Guarded `scripts/reset-dev-db.mjs` | Drop & recreate local development schema, re-run migrations, and re-seed   |

---

## 2. Authoring a New Migration (Phases 12.2+)

1. Update [`apps/api/prisma/schema.prisma`](../../apps/api/prisma/schema.prisma) following [`docs/architecture/database-conventions.md`](../architecture/database-conventions.md):
   - UUIDv4 primary keys (`@id @default(uuid()) @db.Uuid`)
   - Explicit snake_case table (`@@map`) and column (`@map`) names
   - Integer `TZS` monetary columns (`Int` / `BigInt`, never `Float`)
   - `Timestamptz(6)` UTC timestamps (`created_at`, `updated_at`)
2. Generate and inspect the SQL migration locally:
   ```bash
   pnpm db:migrate -- --name add_staff_and_roles
   ```
3. Review the generated `apps/api/prisma/migrations/<timestamp>_<name>/migration.sql` line by line before committing:
   - Never commit destructive `DROP TABLE` / `DROP COLUMN` changes without an explicit expand-and-contract rollout plan.
   - Add raw PostgreSQL `CHECK` constraints or partial unique indexes directly to `migration.sql` where Prisma's PSL syntax does not express them natively.
4. Run `pnpm db:generate` and commit both `schema.prisma` and the new `migrations/` folder together.

---

## 3. Destructive Reset Safeguards (`db:reset:dev-only`)

[`apps/api/scripts/reset-dev-db.mjs`](../../apps/api/scripts/reset-dev-db.mjs) enforces four independent safety gates before invoking `prisma migrate reset --force`:

1. `NODE_ENV` must not be `production`.
2. `APP_STAGE` must be `development` or `test` (never `staging` or `production`).
3. `DATABASE_URL` hostname must be `127.0.0.1` or `localhost` (remote hosts are rejected).
4. Either `JERSEYTZ_CONFIRM_DEV_DB_RESET=1` or `--confirm-dev-reset` must be passed explicitly:
   ```bash
   JERSEYTZ_CONFIRM_DEV_DB_RESET=1 pnpm db:reset:dev-only
   ```

---

## 4. Production Deployment Discipline

- **Never run `prisma migrate dev` or `prisma db push` in CI, staging, or production.**
- **Never run `prisma migrate deploy` inside `apps/api/Dockerfile` `CMD` or `ENTRYPOINT`.** When horizontal API replicas boot simultaneously, concurrent schema locks cause startup race conditions. Run `pnpm db:migrate:deploy` as a single pre-deploy release job prior to rolling out new container instances.
