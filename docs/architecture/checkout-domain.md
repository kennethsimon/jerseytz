# Checkout

A checkout binds to an owned cart and its revision. Quoting validates current catalogue, printing, geography, delivery and stock. A quote records a canonical fingerprint and expires after fifteen minutes. Confirmation recalculates the fingerprint in a serializable transaction before creating the order, its item snapshots and holds, and closing the cart.

Production and staging order placement is disabled by default. `COMMERCE_ENABLE_PENDING_ORDERS=true` permits creating payment-pending orders for controlled operation. No checkout method in Phase 12.4 collects money.
