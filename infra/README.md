# JerseyTZ Infrastructure Directory

This directory is reserved for Phase 12.1+ local backing-service orchestration (`docker-compose.yml` for PostgreSQL 16, Redis 7, and local S3-compatible object storage) and deployment manifests.

No mock or placeholder infrastructure containers are required during Phase 12.0: both `@jerseytz/storefront` and `@jerseytz/admin` run directly via `pnpm dev` using `@jerseytz/dev-persistence`.
