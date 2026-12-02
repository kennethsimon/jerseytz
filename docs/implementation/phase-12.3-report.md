# Phase 12.3 implementation report

## Executive summary

Phase 12.3 was resumed on `feat/phase-12.3-catalogue-media-inventory` at Phase 12.2 commit `f179fa6`. The previous worktree already held the catalogue schema, initial catalogue and personalization services, and object-storage adapters. This phase connected those modules to NestJS, completed transactional inventory, connected the existing separate Next.js admin and storefront, and exercised the combined workflows against local PostgreSQL 16 and Redis.

## Database architecture

The [catalogue entity diagram](../architecture/catalogue-domain.md) and [inventory entity diagram](../architecture/inventory-domain.md) show the relationships in Prisma. Migration `20261202060000_catalogue_media_inventory` creates 27 models:

| Area      | Models                                                                                                                                                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Catalogue | `Product`, `ProductVariant`, `ProductMedia`, `ProductSlugRedirect`, `ProductPersonalizationConfig`, `Team`, `TeamLeague`, `League`, `Brand`, `Season`, `Collection`, `CollectionProduct`, `CollectionRule`                                                               |
| Media     | `MediaAsset`, `MediaUpload`                                                                                                                                                                                                                                              |
| Inventory | `InventoryLocation`, `InventoryStorePolicy`, `InventoryBalance`, `InventoryMovement`, `InventoryAdjustment`, `InventoryAdjustmentItem`, `InventoryTransfer`, `InventoryTransferItem`, `StockCount`, `StockCountItem`, `InventoryReservation`, `InventoryReservationItem` |

Unique keys cover slugs, SKUs, size-and-edition combinations, location codes, variant/location balances, line references and operation replay where applicable. Foreign keys preserve historical variant and location relations. SQL checks enforce product price comparisons, nonnegative amounts and thresholds, personalization bounds, reserved and unavailable units within on-hand stock, distinct transfer locations, receipt quantities and positive reservation quantities. Indexes cover catalogue status and taxonomy, stock history and reservation expiry. PostgreSQL GIN indexes cover product full-text search and trigram lookup on products, teams, leagues and brands.

## API implementation

All routes below sit under `/api/v1`. The checked-in OpenAPI document provides exact methods and input schemas. Staff endpoints require a staff session and an allowed origin with a CSRF token for cookie-based mutations. Inventory writes enforce location scope. Most posting operations require an idempotency key.

| Routes                                                                                                                                                                                                                                                                                    | Access                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /catalogue/storefront-bundle`, `/products`, `/products/:slug`, `/teams`, `/teams/:slug`, `/leagues`, `/leagues/:slug`, `/brands`, `/brands/:slug`, `/collections`, `/collections/:slug`, `/collections/:slug/products`, `/search`, `/filters`, `/sitemap-entries` under `/catalogue` | Public                                                                                                                                      |
| `GET /media/public/:key` and `PUT /media/uploads/:id/content`                                                                                                                                                                                                                             | Public verified media, or a valid local upload grant for the PUT route                                                                      |
| `GET /admin/catalogue/workspace`, `/admin/products`, `/admin/products/:id`, `/admin/products/:id/variants` and `/admin/products/export-csv`                                                                                                                                               | `products.read`                                                                                                                             |
| `POST /admin/products`, `/admin/products/:id/duplicate`                                                                                                                                                                                                                                   | `products.create`                                                                                                                           |
| Product and variant updates, variant creation, publish and unpublish                                                                                                                                                                                                                      | `products.update`. Pricing operations and supplier cost require additional permissions                                                      |
| Product archive and delete                                                                                                                                                                                                                                                                | `products.archive` and `products.delete`, respectively                                                                                      |
| Product bulk operations and CSV dry-run/apply                                                                                                                                                                                                                                             | `products.update`, plus `products.create` for CSV and action-specific permissions for bulk                                                  |
| Team, league, brand and collection lists and details, seasons list and collection rule preview                                                                                                                                                                                            | `products.read`                                                                                                                             |
| Team, league, brand and collection writes, season creation                                                                                                                                                                                                                                | Entity-specific `*.manage` permission, or `products.update` for seasons                                                                     |
| Media list/detail, upload initiate/complete, metadata edit, processing retry, archive and cleanup under `/admin/media`                                                                                                                                                                    | Per-action permissions for CMS, media and product staff in the OpenAPI document and controller. Archive and cleanup require `media.delete`  |
| `GET /admin/inventory` with `low-stock`, `movements`, `locations`, `adjustments`, `policy`, `transfers` and `stock-counts` subroutes. `GET /admin/overview/catalogue-inventory-metrics`                                                                                                   | `inventory.read`                                                                                                                            |
| Create/update inventory locations                                                                                                                                                                                                                                                         | `inventory.approve_adjustment`                                                                                                              |
| Create adjustment                                                                                                                                                                                                                                                                         | `inventory.adjust` or `inventory.receive` by line operation. Corrections, set quantities and opening balances additionally require approval |
| Update variant configuration and inventory policy                                                                                                                                                                                                                                         | `inventory.adjust` and `settings.manage`, respectively, with all-location scope                                                             |
| Create, dispatch or cancel transfers, record receipt                                                                                                                                                                                                                                      | `inventory.transfer`, plus `inventory.receive` for receipts                                                                                 |
| Start, edit, cancel or complete stock count                                                                                                                                                                                                                                               | `inventory.count`, plus `inventory.approve_adjustment` to complete                                                                          |
| Reserve, release, expire and consume                                                                                                                                                                                                                                                      | Internal Inventory service methods                                                                                                          |

## Catalogue migration

The verified source was a JSON export of the repository's legacy development fixture. The dry-run checked references and emitted counts. An apply run against an empty, temporary PostgreSQL database verified the committed row counts separately.

| Records                                     | Dry-run |    Isolated apply |
| ------------------------------------------- | ------: | ----------------: |
| Products                                    |       8 |          8 drafts |
| Variants                                    |      48 |                48 |
| Teams                                       |       8 |                 8 |
| Leagues                                     |       6 |                 6 |
| Brands                                      |       9 |                 9 |
| Collections                                 |       4 |          4 drafts |
| Media references requiring review           |      25 | 0 assets imported |
| Variants without a verified opening balance |      48 |                48 |
| Duplicate or failed source records          |       0 |                 0 |

Production data migration, asset usage review and opening balances require an approved source export and physical stock counts. The [migration procedure](../development/catalogue-migration.md) and [opening balance procedure](../development/stock-opening-balances.md) document the handoff.

## Media infrastructure

The local object-storage adapter was verified with authenticated, signed upload, validation, generated WebP derivatives, public retrieval and attachment protection. An AWS SDK adapter implements S3-compatible storage and Cloudflare R2 presigned PUT. Files are quarantined before inspection and published only after validation and processing. The storefront serves card and detail renditions through its media proxy. Staff can retry failed processing, update metadata and archive assets after checking usage.

Live R2 and the optional edge endpoint await a private staging bucket, bucket-scoped credentials, a CORS policy and approved assets. See the [R2 setup](../development/cloudflare-r2-setup.md).

## Inventory integrity

PostgreSQL serializable transactions commit balances, ledger movements, operation records and audit events together. Bounded retries handle serializable and unique-write conflicts. The application appends movements with before/after amounts. Available equals on hand less reserved and unavailable. Dispatch moves stock from available at source to incoming at destination. Receipt supports any valid outstanding amount and updates on hand. A version captured by the stock count protects approvals from overwriting subsequent changes.

Reservations are internal. They use verified balances and can be released, consumed or expired. A periodic sweep expires stale holds. Product availability is derived from eligible verified balances. Customer limits prevent exact warehouse counts from being exposed.

## Frontend integration

- Storefront listing and filters, collection and taxonomy routes, search and suggestions, product detail and personalization display, wishlist, bag, API-backed images and catalogue sitemap all consume the published snapshot in production.
- The separate admin Next.js app now reads and writes live products, variants, publication, pricing, product personalization, teams, leagues, brands, collections and media. The admin inventory views read live balances and movements and can adjust stock, manage locations, dispatch and receive transfers, record physical counts, change variant thresholds and edit supported inventory policy. The overview displays live catalogue and scoped inventory metrics.
- Development preview still uses its existing fixtures. The authenticated product workspace has bounded snapshot sizes. Its existing JSON import and bulk editing apply individual API changes with partial failure feedback. The backend CSV endpoints are separate. The live inventory CSV import UI and transfer cancellation UI still need wiring.

## Verification

A representative desktop editor and mobile storefront page were captured during the authenticated browser lifecycle.

| Check                                                                   | Exit code | Result                                                                                                                                                       |
| ----------------------------------------------------------------------- | --------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm db:validate` and isolated Prisma migration deploys                |         0 | Valid schema and clean application of all migrations                                                                                                         |
| Catalogue migration dry-run and isolated apply                          |         0 | 8 draft products, 48 variants and zero opening balances                                                                                                      |
| `pnpm test`                                                             |         0 | 80 tests passed across shared packages, API unit tests, storefront and admin                                                                                 |
| `pnpm --filter @jerseytz/api test:all`                                  |         0 | 56 tests passed, including API E2E and six PostgreSQL inventory scenarios                                                                                    |
| `pnpm exec playwright test`                                             |         0 | 13 browser tests passed. Product creation, image upload, draft exclusion, stock receipt, publish, search, bag, archive and partial transfer receipt verified |
| `pnpm build` and final `pnpm build:storefront`                          |         0 | API, admin and storefront production builds passed                                                                                                           |
| `pnpm api:openapi`, `pnpm api:client:generate`, `pnpm api:client:check` |         0 | Generated and verified the API contracts with zero drift                                                                                                     |
| `pnpm test:photos` against a production storefront                      |         0 | One test passed. All five homepage collection and campaign photos loaded                                                                                     |
| `pnpm typecheck`                                                        |         0 | All packages and applications passed                                                                                                                         |
| `pnpm lint`, `pnpm format:check` and `pnpm audit --audit-level=high`    |         0 | Lint reported four existing React dependency warnings. Format and dependency audit passed                                                                    |

The final API and browser runs reported zero failures and zero skips. Earlier runs exposed missing DTO metadata in the browser test server, an empty response for an unset inventory policy, and a cached build-time sitemap. The browser fixture uses the compiled Nest application, the policy endpoint returns an explicit default response, and the sitemap now reads live data at request time. The isolated tests also cover a concurrent removal versus reservation, repeated expiry, double receipts, stale stock counts and transaction rollback.

## Audit remediation

| Finding                                    | Status             | Evidence                                                                                                                                      |
| ------------------------------------------ | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| REM-001 cross-app development file readers | Partially resolved | Production catalogue and inventory use staff and public NestJS endpoints. Fixture adapters remain for development and deferred commerce areas |
| REM-002 business JSON persistence          | Partially resolved | Catalogue and inventory are backed by PostgreSQL. Cart, order and fulfillment persistence remain future phases                                |
| REM-008 R2 media and commercial rights     | Partially resolved | An S3-compatible adapter and locally tested storage workflow are implemented. Staging R2 and asset rights clearance are pending               |
| REM-017 strict DTO validation              | Extended           | Catalogue, media and inventory command DTOs are validated in the compiled browser/API runtime                                                 |

## Remaining requirements and Phase 12.4 readiness

The branch supports starting Phase 12.4 implementation against database-backed catalogue and stock services. Production cart and order submission still need server pricing, persisted cart/order data, reservation handoff and expiry handling, customer and fulfillment workflows, returns, and live payment integration.

Before launch, verify real R2 staging behavior, migrate approved data and media, verify stock and test with production-sized data. Stock adjustment draft/reversal workflows, browser coverage for every inventory action, complete response DTO coverage and dedicated S3-compatible adapter integration coverage also remain open. Full production go-live depends on those operational checks and the subsequent commerce phases.
