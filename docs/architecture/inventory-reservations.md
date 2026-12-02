# Inventory reservations

Inventory exposes an internal reservation service to future backend callers. A reservation starts active with an owner reference, expiry and variant-location quantities. Stock becomes reserved in the same transaction that creates the hold. Release or expiry returns held stock to availability. Consumption decreases reserved and on-hand together.

A periodic, bounded sweep resolves expired active reservations. If several API instances see the same row, serializable transactions and transition checks ensure its quantities are released once. Successful commands and lifecycle transitions append movement and audit history. The cart, checkout and orders will need to supply stable operation keys and handle expiry before payment handoff in Phase 12.4.
