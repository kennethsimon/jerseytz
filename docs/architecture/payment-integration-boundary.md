# Payment integration boundary

Only a future trusted payment adapter may call `CommerceOperations.recordVerifiedPayment`. The command accepts an order ID, verified provider reference, amount and TZS currency. It confirms the order only when the reference and amount can be applied to a live unpaid order and all its reservations can be retained. It moves late or otherwise ineligible confirmations into reconciliation without restoring released stock. The command has no HTTP route.

Phase 12.5 owns provider credentials, signed webhooks, payment attempts, reconciliation, financial settlement and refund execution. There is no production payment simulation or browser-controlled mark-as-paid path.
