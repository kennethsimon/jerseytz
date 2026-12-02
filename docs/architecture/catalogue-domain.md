# Catalogue domain

The NestJS catalogue module owns the PostgreSQL product, variant, taxonomy and collection records. Prices use integer TZS. A variant can override the selling and compare-at price. Product and variant supplier costs require the staff cost permission. The public projection omits costs, SKUs, barcodes, storage keys and location balances.

```mermaid
erDiagram
    Season o|--o{ Product : identifies
    Team o|--o{ Product : represents
    Brand o|--o{ Product : supplies
    League o|--o{ Team : primary_competition
    Team ||--o{ TeamLeague : enters
    League ||--o{ TeamLeague : includes
    Product ||--o{ ProductVariant : offers
    Product ||--o{ ProductSlugRedirect : preserves
    Product ||--o{ ProductMedia : displays
    MediaAsset o|--o{ ProductMedia : supplies
    MediaAsset o|--o{ MediaUpload : receives
    MediaAsset o|--o{ Team : crest
    MediaAsset o|--o{ League : logo
    MediaAsset o|--o{ Brand : logo
    MediaAsset o|--o{ Collection : cover
    Product ||--o| ProductPersonalizationConfig : configures
    Product ||--o{ CollectionProduct : appears_in
    Collection ||--o{ CollectionProduct : orders
    Collection ||--o{ CollectionRule : evaluates
```

Manual collections order explicit product links. Automated collections evaluate validated conditions using all or any matching. Public listing, filters, search, typeahead and sitemap project published records. PostgreSQL search uses text search and trigram indexes alongside normalized taxonomy and product terms. The current large workspace and storefront snapshots should be profiled before assuming they can handle a large assortment.

The API owns publication and stock decisions. The separate Next.js admin uses authenticated catalogue endpoints. The Next.js storefront hydrates a request-scoped, published snapshot so library components can use the same catalogue for listing, search, wishlist and product detail.
