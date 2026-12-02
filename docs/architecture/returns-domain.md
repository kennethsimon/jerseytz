# Returns

A customer can request a return for a delivered order line they own. An optional merchant-configured `COMMERCE_RETURN_WINDOW_DAYS` is measured from delivery. Staff approve or reject, record physical receipt, and record inspection with a sellable, damaged, quarantine or rework disposition. Sellable units are restored through inventory in the same transaction that closes the return. Personalized returns can be reviewed but cannot restock as ordinary inventory. A separate authorized command records a refund review event.

The current workflow uses one request per complete order line. Partial quantities and dedicated downstream rework and quarantine handling remain open.
