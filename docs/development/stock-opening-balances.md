# Initialize stock balances

Review stock by physical location and variant SKU. Correct the catalogue identifiers before posting quantities. Create locations and enable stock tracking on the relevant variants. For each location, post an adjustment using the `opening_balance` operation with counted on-hand quantities and a written reason. An authorized staff session needs the approval permission and access to the location.

Use `POST /api/v1/admin/inventory/adjustments` and store its idempotency key, reference and audit trail. Reuse the key when retrying the same request. An explicit zero is a valid verified count. A missing balance leaves availability unknown and prevents purchase. Review the movement history before publishing the associated listings. Later changes should use an ordinary adjustment or a new physical stock count.
