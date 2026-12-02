# Test inventory

Run `pnpm test:api:integration` for PostgreSQL 16 integration tests, `pnpm test:api:e2e` for the authenticated HTTP workflows, and `pnpm test:e2e` for browser coverage. The API helpers create isolated PostgreSQL clusters or isolated schemas in `TEST_DATABASE_URL`. Use a dedicated PostgreSQL and Redis instance for Playwright if setting `DATABASE_URL` or `REDIS_URL`.

Inventory integration tests exercise competing reservations, duplicate adjustments and receipts, rollback, location restrictions and stale counts. The Playwright suite exercises an admin partial transfer receipt and verifies the destination balance. The production storefront suite uses an explicit fixture seeded by the Playwright runner.
