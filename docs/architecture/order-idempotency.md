# Checkout idempotency

Confirmation requires an idempotency key. The owned checkout ID, canonical request fingerprint and key digest identify its outcome. A unique checkout-to-order relation and a serializable transaction ensure parallel confirmations cannot create multiple orders. An exact retry returns the committed order and a changed payload conflicts.

Dispatch and return disposition check and advance lifecycle state inside the same transaction as their inventory movements. Repeating a completed operation cannot consume or restore the same stock twice.
