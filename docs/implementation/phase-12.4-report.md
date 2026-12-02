# Phase 12.4 commerce implementation report

## Executive summary

Phase 12.4 branches from the verified Phase 12.3 catalogue and inventory baseline at `70828bf`. It adds persistent guest and customer carts, account wishlists, server-side TZS quotations, durable order snapshots, inventory holds, staff drafts, printing and inspection, picking and packing, manual shipment tracking and returns. The storefront and staff dashboard remain separate Next.js applications. The original development preview flows are retained.

Orders stay unpaid until a future trusted payment adapter confirms them. Production and staging online order placement default to disabled. Configure the delivery rates and pickup eligibility before allowing pending orders in an isolated staging environment.

## Database and API

The migrations `20261202080000_commerce_engine` and `20261202080100_commerce_operations` introduce carts and lines, wishlist items, delivery rates, checkout sessions, orders and order lines, order timelines, outbox events, staff drafts, printing jobs, shipments, and returns. Transactional order lines link to the existing Phase 12.3 reservation ledger. Unique indexes enforce one active scoped cart, unique checkout conversion, unique line configuration, unique provider reference and one return and printing job per line. SQL checks protect quantities and TZS totals.

- Public commerce routes cover cart mutations, delivery options, checkout session, quote and confirmation, guest confirmation, and scoped tracking. Cart and checkout writes validate origin and CSRF. Anonymous order tracking is bound to the originating cart credential.
- Customer routes cover wishlists, order history, order details, unpaid cancellation and returns. The queries scope records to the authenticated customer. Profile and saved-address APIs remain in customer identity.
- Staff routes cover orders, drafts, cancellation, configured delivery rates, printing, fulfillment, shipment tracking and returns. Writes use separate permissions for packing, dispatch, tracking, inspection, stock receipt and refund review. Order and operational queries enforce warehouse scope. Staff drafts are scoped to their creator.

See the [entity relationships](../architecture/order-domain.md) and the checked-in [OpenAPI contract](../../apps/api/openapi.json).

## Transaction and inventory integrity

The commerce module recalculates the current product and variant price, printing surcharge, delivery rate, available stock and checkout revision before confirmation. It serializes order writes with the reservation ledger. Each order item carries its purchase-time snapshot and reservation identity. A checkout idempotency key with a matching request returns the existing order. A price, delivery or cart version change requires a new quote. Unpaid cancellation and expiry release stock in the same transaction as the status update and outbox event.

Verified payment is an internal method. It validates the expected amount, confirms the order and preserves its active stock holds in one transaction. Late payment records a reconciliation event and leaves the order state and stock as recorded. Provider credentials, signed webhooks, payment attempts and actual refund execution belong to Phase 12.5.

## Fulfillment, personalization and returns

Payment confirmation creates a printing job for each customized line. Production states require a print review before the line is eligible for shipment. Rework sends the job back through production and inspection. Staff can allocate subsets of complete order lines to different shipments. Staff confirm a picking checklist, pack, dispatch and record delivery. Dispatch consumes each assigned reservation once. The staff shipment view can print a packing slip.

A customer may request a return for an owned, delivered line. A configurable merchant return window is optional. Staff approve or reject, record physical receipt and then record an inspection and disposition. Authorized staff can restore inspected sellable stock once. Personalized returns cannot re-enter ordinary sellable stock. A separate event requests refund review. The API never marks a refund complete.

## Frontend

The storefront uses the backend for the live bag, signed-in wishlist, checkout, unpaid order confirmation, customer order history, tracking, cancellation and return requests. It continues to use the existing checkout field, account and tracking components where they fit the backend. The staff app uses live order and draft pages, delivery rates, production queue, fulfillment checklist, shipment detail and return detail. The live workflows reuse the existing admin shell, table, form and status styles.

## Verification

| Check                                                                   | Exit code | Result                                                                              |
| ----------------------------------------------------------------------- | --------: | ----------------------------------------------------------------------------------- |
| Prisma validation and migration deploys against isolated PostgreSQL 16  |         0 | Both commerce migrations applied with the prior migration chain                     |
| `pnpm --filter @jerseytz/api test:all`                                  |         0 | 63 tests passed, including seven commerce integration cases                         |
| `pnpm exec playwright test`                                             |         0 | 14 tests passed and one production-only test was skipped in the development project |
| `pnpm build`                                                            |         0 | NestJS and both Next.js production builds passed                                    |
| `pnpm typecheck`                                                        |         0 | Workspace packages and apps passed                                                  |
| `pnpm lint` and `pnpm format:check`                                     |         0 | Four hook dependency warnings, zero lint errors                                     |
| `pnpm api:openapi`, `pnpm api:client:generate`, `pnpm api:client:check` |         0 | API specification and generated client in sync                                      |
| `pnpm audit --audit-level=high`                                         |         0 | No known vulnerabilities reported                                                   |

Commerce tests use synthetic identities and stock. They cover cross-owner denial, shared guest merge, quote drift, duplicate confirmation, competition for the last unit, expiry and payment reconciliation, pick-before-pack, duplicate dispatch and restock, and personalized draft conversion with rework and inspection. Playwright verified guest checkout with an expiring quotation, unpaid confirmation and tracking access from the checkout browser. A separate browser received no order details. Desktop checkout and mobile confirmation were captured from this flow.

## Audit remediation

| Finding                                         | Status             | Evidence                                                                                                                  |
| ----------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| REM-001 production file-backed commerce readers | Partially resolved | Live carts, checkout, orders, printing, fulfillment and returns call NestJS. Local preview and deferred workspaces remain |
| REM-002 PostgreSQL commerce persistence         | Partially resolved | Shopping and operational mutations commit in PostgreSQL with atomic stock holds and durable events                        |
| REM-004 customer account                        | Extended           | Owned order history, wishlist and return requests are backed by the customer session                                      |
| REM-005 payment integration                     | Pending            | Trusted verified-payment boundary and reconciliation events exist. No provider has been integrated                        |

## Remaining acceptance gaps

- Fulfillment and returns allocate full order lines. Per-unit picking, partial return quantities and rework stock handling still need dedicated workflows.
- The staff draft form creates one line at a time per draft. The API accepts multiple lines and supports editing. Draft duplication, the multi-line editor, post-confirmation order amendments and staff notes remain open.
- The delivery model supports region and district rates and pickup. Rich delivery zones, rate disabling in the admin, and full zone or courier operations remain open.
- Guest tracking is available on the originating browser. Recovery through a verified contact challenge and customer notifications remain open. Authenticated wishlists are persisted. Guest wishlist migration remains open.
- Customer checkout can select a saved address from the account API. Explicit tax rules and promotion integration remain open.
- Outbox processing provides durable enqueue and acknowledgement. External consumers, cart retention cleanup, detailed order overview metrics and PDF downloads remain open.
- The separate staff test suite verifies existing access and catalogue flows. Automated production printing, fulfillment and returns were exercised through PostgreSQL integration tests. A complete staff browser journey for those new operational commands remains open.

The branch can serve as the technical starting point for Phase 12.5. Live R2, approved catalogue import and verified opening balances from Phase 12.3 remain prerequisites for a production cutover, alongside payment and tax setup.
