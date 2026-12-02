# Inventory concurrency

The Inventory service runs balance mutations in PostgreSQL serializable transactions. Each posting writes the operation, balances, movements and audit event together. It retries Prisma transaction conflicts and unique-write races with a short delay. Database checks protect integer balance bounds, required positive quantities and the relationship between reserved, unavailable and on-hand stock.

Idempotency keys are scoped by actor, operation and resource. Replaying a stock adjustment, reservation or transfer operation reuses its committed result. Clients should preserve a key while retrying the same operation. UI workflows that make multiple API calls can have a partially completed sequence and should reload before resubmitting after an ambiguous response.

The ledger records before and after values and the actor and business reference. Application services append movements. An absent or unverified balance cannot supply reservations, and an overdrawn change fails before committing. Stock counts compare the version captured at creation with the current balance version. Conflicts require reviewing current stock and starting a fresh count.
