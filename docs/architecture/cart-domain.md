# Cart and wishlist

PostgreSQL stores active carts, line configurations and customer wishlist items. An anonymous browser receives a random HttpOnly ownership cookie and a separate CSRF cookie. Only a SHA-256 ownership digest is stored. Authenticated requests use the customer session and its CSRF protection. A customer's first cart access merges an owned guest cart transactionally. The old cart loses its guest ownership. Cart reads reprice lines and report invalid or unavailable selections.

Variant and printing configuration form a cart line identity. Individual variant quantities across configurations are limited to 10. Adding items never reserves stock. Customer wishlists reference active products. Anonymous wishlist choices remain in the browser.

The production bag uses the backend. The existing browser-only preview remains available in development and preview data stays ephemeral to that workflow.
