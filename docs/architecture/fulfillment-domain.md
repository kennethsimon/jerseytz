# Fulfillment and inventory

Paid orders can be split into shipments by entire line. The shipment creation command checks location scope, payment and required printing inspection. A shipment starts in picking. Staff confirm the full assigned line checklist before packing. It then advances through packed, dispatched and delivered. Dispatch consumes each line reservation through the Inventory service in the same transaction as the shipment event. Packing does not deduct inventory.

The current workflow does not split a line's quantity across shipments. Packaging and quantity reconciliation at item level remain open. The staff shipment workspace provides a printable packing slip.
