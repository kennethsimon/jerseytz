# Backend Architecture (`@jerseytz/api`)

## 1. Overview & Implementation Status

`@jerseytz/api` (`apps/api`) is the NestJS `12` modular monolith backend for JerseyTZ, running on Node.js `22` LTS (native ESM), TypeScript `5.9` (`strict: true`), Prisma `6` (PostgreSQL `16`), Redis `7` (`ioredis`), BullMQ `6`, and Pino `10`.

### Clearly Distinguished Status (Phase 12.1)

- **Implemented & Operational in Phase 12.1:**
  - NestJS application bootstrap (`apps/api/src/{main.ts,bootstrap.ts,app.module.ts}`).
  - Startup Zod environment validation & production fail-closed guards (`src/config/`).
  - Global `ValidationPipe`, `RequestCorrelationMiddleware`, `GlobalExceptionFilter`, `ApiThrottlerGuard`, and `RequestTimingInterceptor` (`src/common/`).
  - Managed `PrismaService` (`src/infrastructure/database/`), `RedisService` + `RedisThrottlerStorage` (`src/infrastructure/redis/`), `QueuesModule` (`src/infrastructure/queues/`), and redacted Pino `LoggingModule` (`src/infrastructure/logging/`).
  - Live `HealthModule` (`/api/v1/health`, `/api/v1/health/live`, `/api/v1/health/ready`) and `SystemModule` (`/api/v1/system/info`).
  - Deterministic OpenAPI specification (`apps/api/openapi.json`) and generated `@jerseytz/api-client` (`packages/api-client`).
- **Proposed Future Business Modules (Phases 12.2–12.8 — Not Yet Implemented):**
  - Customer Identity, Staff Identity, Roles & Permissions (`Phase 12.2`)
  - Catalogue, Media, Inventory (`Phase 12.3`)
  - Cart, Checkout, Orders, Personalization, Fulfillment, Delivery, Returns (`Phase 12.4`)
  - Payments, Refunds, Reconciliation, Provider Webhooks (`Phase 12.5`)
  - Discounts, Marketing, Storefront CMS (`Phase 12.6`)
  - Customers, Support, Notifications (`Phase 12.7`)
  - Analytics, Reporting, Settings, Audit Logging (`Phase 12.8`)

---

## 2. Directory Structure (`apps/api`)

```text
apps/api/
├── src/
│   ├── main.ts                  # Process entrypoint & graceful keep-alive bounds
│   ├── bootstrap.ts             # Shared Express/Helmet/CORS/Versioning/Validation/Swagger setup
│   ├── app.module.ts            # Root module & typed configuration registration
│   ├── swagger.setup.ts         # OpenAPI 3.0 builder & configurable /docs UI
│   ├── config/                  # Zod env schema & typed app/database/redis/security configs
│   ├── common/                  # Decorators, DTOs, filters, guards, middleware, pipes, utils
│   ├── infrastructure/          # DatabaseModule, RedisModule, QueuesModule, LoggingModule, Observability
│   └── modules/
│       ├── health/              # /api/v1/health, /health/live, /health/ready
│       └── system/              # /api/v1/system/info
├── prisma/
│   ├── schema.prisma            # Phase 12.1 system_metadata baseline schema
│   ├── migrations/              # Versioned SQL migrations
│   └── seed.ts                  # Stage-guarded development/test seed script
├── scripts/
│   ├── generate-openapi.mjs     # Offline deterministic OpenAPI JSON emitter
│   └── reset-dev-db.mjs         # Guarded local-only destructive reset script
├── test/
│   ├── unit/                    # Fast unit specs (config, validation, redaction, error mapping)
│   ├── integration/             # Real PostgreSQL 16 & real Redis/BullMQ specs
│   ├── e2e/                     # Supertest HTTP E2E + live @jerseytz/api-client specs
│   └── helpers/                 # Isolated ephemeral Postgres & Redis test harnesses
└── Dockerfile                   # Multi-stage non-root production container build
```

---

## 3. Conventions for Future Business Modules

When introducing a domain module in Phases 12.2+, follow a pragmatic feature-slice layout using only the subdirectories genuinely needed by that domain:

```text
src/modules/catalogue/
├── catalogue.module.ts
├── controllers/          # HTTP transport, DTO binding, Swagger decorators, guard metadata only
├── services/             # Application use cases & explicit Prisma transaction orchestration
├── dto/                  # Request/response DTOs validated by class-validator
├── mappers/              # Explicit DB entity -> public/admin DTO projections (no accidental field leaks)
└── domain/               # Pure domain rules (or imported from @jerseytz/domain)
```

### Architectural Anti-Patterns Prohibited in `@jerseytz/api`

1. **No direct `PrismaService` calls inside Controllers:** Controllers handle HTTP concerns only and delegate to explicit domain services.
2. **No generic repository wrappers obscuring Prisma:** Services query `this.prisma` or explicit domain data-access helpers so SQL `SELECT ... FOR UPDATE`, `include` graphs, and transaction boundaries remain transparent.
3. **No circular NestJS `forwardRef()` module cycles:** Cross-module communication flows one way through exported domain services and `@jerseytz/contracts` types.
4. **No premature CQRS or microservices:** Use straightforward transactional services inside the modular monolith.
