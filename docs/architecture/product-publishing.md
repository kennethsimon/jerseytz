# Product publishing

Create products as drafts. Before publishing, staff must provide the required product descriptions and taxonomy, valid TZS pricing, ready product media and valid active variant combinations. A stock count or opening balance is needed before a tracked variant with unknown stock can be purchased. Staff can make active products invisible, move them back to draft, or archive them. Restore archived products to draft before revalidating publication.

Product slugs are unique. Changing a slug preserves its previous value as an alias so the storefront can redirect to the current URL. Public catalogue requests exclude drafts and archives. The storefront requests a fresh snapshot for each render and uses the same projection for listing, product metadata and sitemap output.

Every catalogue and inventory change remains subject to permissions in NestJS, including separate permissions for changing prices, viewing costs and archiving. The browser reads catalogue prices for display. Authoritative pricing and stock at order submission belong in Phase 12.4.
