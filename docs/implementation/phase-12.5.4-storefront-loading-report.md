# JerseyTZ Phase 12.5.4 storefront loading

The club and league discovery controls now update one persistent catalogue workspace. During a slow transition, the header, breadcrumb, title, discovery rails, filters, and toolbar stay visible. The destination gets an immediate pending treatment. At 160 ms, product-card placeholders replace the visible grid if the transition is still pending. The URL drives the committed scope and controls.

## Catalogue architecture

The old `shop/loading.tsx` wrapped the entire catch-all route. League and club links changed that route segment, replacing the catalogue with a generic loading view and remounting interactive controls. Meanwhile, the products and local filter engine were already available from the storefront's server-rendered catalogue snapshot.

The new `shop/layout.tsx` mounts the workspace once. Its client component reads the committed pathname, and the catch-all server page still validates scopes, handles editorial redirects, and generates canonical metadata. Discovery links keep normal URLs and modified-click behavior. A React transition handles scope changes and disables actions on the previous product results while the request is pending. Shared refinements such as size, brand, season, type, price, search text, and sorting carry forward. The destination takes ownership of the category, league, and team and resets pagination. Checkbox, sort, price, and pagination updates on the current page still use native history and local matching. The mobile drawer and separately expanded filters retain their UI state.

The result count becomes an accessible update message during a transition. The region exposes `aria-busy`, and individual skeletons are hidden from assistive technology. The old results occupy the same space while the skeleton threshold runs. A service failure displays a local retry action when the catalogue snapshot is unavailable. Genuine empty results still offer a way to clear filters or browse.

## Loading audit

| Surface | Loading behavior |
| --- | --- |
| Homepage | The hero, campaigns, collections, and merchandise sections consume the same published storefront snapshot. This phase retained the root data boundary and publication rules. Independent homepage streaming remains outstanding. |
| Catalogue | Persistent discovery rails, filters, toolbar and heading. The results use the real responsive grid for placeholders, with an accessible pending label and local retry. |
| Search | The overlay stays mounted. The immediate input and deferred local ranking use the same published data, with old suggestions temporarily inert. A slower update can show card placeholders. Existing keyboard navigation, history and dismissal remain available. |
| Product details | A dedicated responsive placeholder mirrors the gallery, thumbnails, title, price, sizes, purchase area and information section. The product route resolves aliases and missing products before streaming. The first gallery image keeps priority, secondary photos remain lazy, and a failed image is tracked by source. Related jerseys are computed from the same snapshot. |
| Bag and wishlist | The bag and wishlist have initial loading placeholders under their headings. Live bag quantity, removal and undo feedback waits for the existing queue's authoritative response. The wishlist waits for initial guest or account resolution before showing its empty state. |
| Checkout | Initial restoration has form and summary placeholders. Live delivery options load inside their section, with a retry action that keeps the entered fields. The summary reports quote or discount work. A quote that finishes after the details were edited is discarded. |
| Payment and authentication | Reviewed the existing payment verification, disabled submission and button messages, field validation, session checks, and payment status handling. These continue to use the existing authoritative states. No payment provider was exercised. |
| Account | The session guard runs before streaming section content. Order history gets a row-shaped fallback, while other authenticated sections share a simpler layout. Individual order ownership checks run before rendering order content. |
| Support and editorial | No additional transition boundary was added. Existing published content and route behavior are retained. |

Shared visual primitives live in `components/shared/Loading.tsx` and `app/styles/loading.css`. The skeleton animation uses the storefront surface color and turns off under reduced motion. Header, footer, media sources, and API contracts use the existing implementation.

## Production comparison

The baseline used `a46c031`. Both production storefronts used the same local published catalogue. The first comparison passed through to the local API and reproduced the full-page fallback. The repeated sweep replayed a captured public bundle through a local server fixture after the API returned HTTP 429. The fixture delayed the **Next.js server's catalogue request**. Playwright regression tests separately hold the browser's RSC navigation, which checks the UI transition without intercepting internal server requests.

The table contains one Chromium sample for each case. Timestamps are relative to the click for transitions and to navigation start for LCP. Request counts cover resource timing entries observed during the initial capture window. JavaScript transfer is the reported wire transfer size within that window, including scripts loaded through default prefetch. Results are local measurements.

| Viewport at 1,000 ms | Heading preserved | First skeleton | Skeleton shown | Navigation observed complete | LCP | CLS | Requests | JavaScript |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1440 before | No | 20 ms | 1,003 ms | 1,282 ms | 120 ms | 0 | 59 | 222,847 B |
| 1440 after | Yes | 169 ms | 845 ms | 1,020 ms | 76 ms | 0 | 61 | 239,936 B |
| 390 before | No | 18 ms | 1,001 ms | 1,272 ms | 40 ms | 0 | 56 | 222,847 B |
| 390 after | Yes | 168 ms | 849 ms | 1,025 ms | 68 ms | 0 | 42 | 224,623 B |

- At 100 ms, the transition completed in 116 ms with no skeleton. At 300 ms, the skeleton appeared at 167–169 ms. At 3,000 ms, the skeleton remained local and the transition completed in 3,025 ms.
- Widths tested were 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px. Observed grid columns were two through 430 px, three at 768 and 1024 px, and four at 1280 px and above in the tested layout. No horizontal document overflow was measured.
- A server-side timeout reached the catalogue's failure state. Removing the delay and selecting Try again restored four cards.
- The measurements show increased desktop JavaScript transfer in this sample. They do not establish an LCP improvement across devices. No reliable field INP was collected. Gallery and product-card image aspect ratios use their existing CSS. The fixture gallery contains a single photo per product, so it did not exercise alternate-photo switching.

## Visual evidence

| State | Before | After |
| --- | --- | --- |
| Homepage | [Desktop](screenshots/phase-12.5.4/before-homepage.jpg) | [Desktop](screenshots/phase-12.5.4/after-homepage.jpg) |
| Club catalogue | [Desktop](screenshots/phase-12.5.4/before-club-1440.jpg) | [Desktop](screenshots/phase-12.5.4/after-club-1440.jpg) |
| League catalogue | [Desktop](screenshots/phase-12.5.4/before-league-1440.jpg) | [Desktop](screenshots/phase-12.5.4/after-league-1440.jpg) |
| League switch with expanded price filters | [Previous route fallback](screenshots/phase-12.5.4/before-league-pending-1440.jpg) | [Grid-only loading](screenshots/phase-12.5.4/after-league-pending-1440.jpg) |
| Mobile catalogue | [Resting](screenshots/phase-12.5.4/before-club-390.jpg) · [Pending](screenshots/phase-12.5.4/before-league-pending-390.jpg) | [Resting](screenshots/phase-12.5.4/after-club-390.jpg) · [Pending](screenshots/phase-12.5.4/after-league-pending-390.jpg) |
| Search overlay | [Matching jerseys](screenshots/phase-12.5.4/before-search.jpg) | [Matching jerseys](screenshots/phase-12.5.4/after-search.jpg) |
| Product details | [Loaded](screenshots/phase-12.5.4/before-pdp.jpg) · [Pending](screenshots/phase-12.5.4/before-pdp-pending-1440.jpg) | [Loaded](screenshots/phase-12.5.4/after-pdp.jpg) · [Pending](screenshots/phase-12.5.4/after-pdp-pending-1440.jpg) |
| Shopping bag | [Empty](screenshots/phase-12.5.4/before-bag.jpg) | [Empty](screenshots/phase-12.5.4/after-bag.jpg) |
| Wishlist | [Empty](screenshots/phase-12.5.4/before-wishlist.jpg) | [Empty](screenshots/phase-12.5.4/after-wishlist.jpg) |
| Checkout | [Empty](screenshots/phase-12.5.4/before-checkout.jpg) · [Delivery pending](screenshots/phase-12.5.4/before-checkout-delivery-pending.jpg) | [Empty](screenshots/phase-12.5.4/after-checkout.jpg) · [Delivery pending](screenshots/phase-12.5.4/after-checkout-delivery-pending.jpg) |
| Account order history | [Development preview](screenshots/phase-12.5.4/before-account-orders.jpg) | [Development preview](screenshots/phase-12.5.4/after-account-orders.jpg) |
| Catalogue timeout | — | [Local error and retry](screenshots/phase-12.5.4/after-catalogue-failure.jpg) |

## Validation commands

| Command | Exit | Result |
| --- | ---: | --- |
| `pnpm lint` | 0 | Architecture boundaries passed. Three pre-existing hook dependency warnings. |
| `pnpm format:check` | 0 | Repository formatting check passed. |
| `pnpm typecheck` | 0 | Workspace type checking passed. |
| `pnpm test` | 0 | 83 package, API unit, storefront and admin tests passed. |
| `pnpm build:storefront` | 0 | Next.js production build passed. |
| `pnpm exec playwright test -c /tmp/jerseytz-1254/playwright.prod.config.mjs catalogue-loading interaction-polish` | 0 | 10 tests against the production storefront. |
| `pnpm exec playwright test -c /tmp/jerseytz-1254/playwright.prod.config.mjs storefront-smoke -g 'renders homepage\|maintains layout'` | 0 | Two smoke tests, including critical accessibility scans and responsive checks. |
| `node /tmp/jerseytz-1254/audit.cjs` | 0 | Fixture comparison, responsive sweep, timeout and retry. The live-API run stopped on HTTP 429 before replay. |
| `node /tmp/jerseytz-1254/extras.cjs` | 0 | Desktop and mobile product loading captures. |
| `node /tmp/jerseytz-1254/account-visual.cjs` | 0 | Before-and-after account order history development previews. |
| `node /tmp/jerseytz-1254/checkout-visual.cjs` | 0 | Paired delivery loading screenshots with the same cart and form fixture. |
| `git diff --check` | 0 | No whitespace errors. |

The Playwright regressions cover delayed league navigation, the latest club intent, result counts, accordion and drawer persistence, sorting, pagination, refresh and browser history. The interaction suite covers native keyboard focus, reduced motion, wishlist feedback, failed add-to-bag, confirmed quantity updates, and delivery retry with the checkout form intact.

## Modified files

- `apps/storefront/app/shop/` and `components/shop/` for the workspace and its pending behavior.
- `apps/storefront/app/products/[slug]/` and `components/shared/Photo.tsx` for product loading, route validation and image fallback.
- `apps/storefront/app/(account)/` and `components/account/AccountLoading.tsx` for authenticated section loading.
- `apps/storefront/components/{bag,checkout,search,shared,layout}/` and associated storefront CSS for localized loading and feedback.
- `tests/e2e/storefront/{catalogue-loading,interaction-polish}.spec.ts` for transition and interaction coverage.

## Remaining work

Separate the homepage's published CMS data from its catalogue data if independent hero and merchandise streaming is needed. Authenticated order-history visuals use the existing preview fixture. Live provider authorization, authenticated rendering over a real session, and final order placement were outside this verification. A staging run with a multi-photo catalogue and representative network and device profiles would broaden gallery, image decoding and performance coverage.
