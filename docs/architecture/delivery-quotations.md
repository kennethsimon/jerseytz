# Delivery quotations

The API validates Tanzania region, district and ward identifiers using the shared geography dataset. Administrators can configure active region-wide or district-specific rates. A delivery address must match the selected rate. Pickup locations must be active and explicitly eligible for pickup and fulfillment.

The allocation policy prefers an eligible default location, then a stable location code order. Each order uses one location that can fulfill every line using verified available stock. If no location qualifies, the quote fails. Pickup has no delivery fee and is fulfilled from its selected location. The quote fingerprint includes amounts and destination. Courier integrations remain a later phase.
