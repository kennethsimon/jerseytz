# Test catalogue media

Run `pnpm test:api:e2e` with PostgreSQL 16 and Redis. The authenticated catalogue lifecycle test issues a local PUT grant, tries to complete a missing object, uploads a generated PNG, checks ready status and dimensions, and verifies that an attached asset cannot be archived. It also checks public retrieval and repeat completion.

Use an isolated `LOCAL_MEDIA_STORAGE_DIR` when manually testing the local test adapter. The test can exercise API validation and delivery. Verify R2 bucket permissions, CORS, grants and edge behavior separately using a staging bucket.
