# JerseyTZ Local Infrastructure

Root Docker Compose definition: [`../docker-compose.yml`](../docker-compose.yml).

## Core Services (`pnpm infra:up`)

- **PostgreSQL (`postgres:16.8-alpine`):** Bound to `127.0.0.1:5432`, database `jerseytz`, volume `jerseytz_postgres_data`, `UTC` storage timezone.
- **Redis (`redis:7.4-alpine`):** Bound to `127.0.0.1:6379`, AOF persistence enabled, `maxmemory-policy noeviction` (required by BullMQ so queued jobs are never silently evicted).

## Optional Local Inspection Profile (`pnpm infra:up:tools`)

Bound strictly to `127.0.0.1` under Compose profile `tools`:
- **Adminer (`127.0.0.1:8080`):** PostgreSQL schema & query inspector.
- **Redis Commander (`127.0.0.1:8081`):** Redis keyspace & BullMQ queue inspector.
- **Mailpit (`127.0.0.1:8025` UI / `127.0.0.1:1025` SMTP):** Local transactional email sink for Phase 12.2+ auth and order notifications.

> **Security Warning:** Default credentials in `docker-compose.yml` (`jerseytz_dev_only`) are strictly for loopback local development. Never expose PostgreSQL or Redis ports to `0.0.0.0` or reuse local credentials in staging or production.
