# Order state machine

Checkout creates `pending_payment` with payment state `unpaid`. An authorized integration can synchronize verified payment and move the order to `confirmed` with payment state `paid`. While unpaid, the order may expire or be cancelled and the transaction releases its holds. `COMMERCE_PENDING_MINUTES` defaults to 30 minutes.

Shipment state is independent of payment. The customer account reports delivered only when all lines have delivered shipments. A late provider confirmation emits a reconciliation event without confirming the order or replacing stock. Administrative generic state writes are excluded.
