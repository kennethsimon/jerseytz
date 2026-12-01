# Redis & Background Jobs Architecture

## 1. Role of Redis vs PostgreSQL

- **PostgreSQL 16 is the sole authoritative store** for customers, catalogue, inventory balances, reservations, orders, payments, refunds, CMS content, and audit logs. Never store the only copy of an order, payment state, or stock reservation in Redis.
- **Redis (`7.4-alpine` / managed Redis)** is strictly an operational accelerator and coordination layer for:
  1. Distributed rate-limiting counters (`RedisThrottlerStorage`, prefix `jtz:<stage>:rl:*`).
  2. BullMQ background job queues (`QueuesModule`, prefix `jtz:<stage>`).
  3. Short-lived cache entries or revocation flags introduced only when measured latency justifies them in Phases 12.2+.

All Redis keys use environment-specific prefixes (`jtz:dev:`, `jtz:test:`, `jtz:staging:`, `jtz:prod:`) configured in `src/config/redis.config.ts`. Docker Compose runs Redis with `--maxmemory-policy noeviction` and `--appendonly yes` so queued BullMQ jobs are never silently evicted under memory pressure.

---

## 2. BullMQ Foundation (`src/infrastructure/queues/`)

- **Default Job Policy (`DEFAULT_BULLMQ_JOB_OPTIONS`):**
  - `attempts: 3` with exponential backoff (`delay: 250ms` base; domain queues override to `1s`–`30s` as needed).
  - Bounded retention (`removeOnComplete: { age: 3600, count: 500 }`, `removeOnFail: { age: 86400, count: 1000 }`) to prevent unbounded Redis memory growth.
- **Implemented Verification Queue:** `system-verification` (`SystemVerificationProcessor`) is registered strictly in isolated test/verification runs (`enableVerificationWorker: true`) and has **zero public HTTP triggers**. Automated integration tests (`test/integration/redis-queues.integration.spec.ts`) verify job enqueueing, correlation ID propagation, transient retry recovery, `UnrecoverableError` permanent failure handling, and clean worker shutdown against real Redis.
- **Planned Domain Queues (Phases 12.4–12.8):**
  - `inventory-reservation-expiry` (releases unpaid stock reservations after 15 minutes)
  - `payments-reconciliation` (polls pending mobile-money STK push statuses at `+30s`, `+90s`, `+5m`)
  - `notifications-outbox` (dispatches transactional Tanzania SMS & Email)
  - `media-processing` (verifies R2 uploads & image metadata)
  - `reports-export` (generates large CSV/JSON exports asynchronously)

### Dedicated Worker Deployment Option

In Phase 12.1, `QueuesModule` runs inside `@jerseytz/api`. Because `QueuesModule.register({ enableWorkers })` separates queue producers from worker consumers, production deployments can scale HTTP API replicas (`ENABLE_QUEUE_WORKERS=false`) independently from dedicated BullMQ worker containers (`ENABLE_QUEUE_WORKERS=true`) built from the same `apps/api/Dockerfile` image when background volume grows.

---

## 3. Durable Transactional Outbox Strategy (For Phase 12.4+ Critical Events)

BullMQ + Redis provides **at-least-once** execution, _not_ cross-datastore transactions with PostgreSQL and _not_ exactly-once delivery:

1. **Outbox Write in Same SQL Transaction:** When a critical business workflow commits in PostgreSQL (e.g. `Order` confirmed or `Refund` approved), the service inserts a `pending` row into a PostgreSQL `outbox_events` / `notification_outbox` table inside the **same `prisma.executeTransaction(...)`** block.
2. **Relay to BullMQ:** Even if Redis is temporarily unreachable or the API process crashes immediately after `COMMIT`, a lightweight relay poller picks up `pending` outbox rows with `FOR UPDATE SKIP LOCKED`, enqueues them into BullMQ with deterministic `jobId = outboxEvent.id`, and marks them `dispatched`.
3. **Idempotent Consumers:** Every BullMQ processor must tolerate duplicate delivery by checking the authoritative PostgreSQL state or unique `idempotency_key` before applying side effects or sending external notifications.
