# Shipments

The shipped record stores its order, assigned lines, lifecycle, carrier, actual tracking reference and delivery timestamp. A non-pickup dispatch requires carrier and tracking. Pickup tolerates an empty carrier. Staff with the appropriate permission and location scope can record the next state. Customer views reflect recorded shipment data and public events.

Guest tracking requires the originating browser's order-ownership cookie. Public order references alone cannot fetch an order. Verified-contact recovery and courier event imports remain open.
