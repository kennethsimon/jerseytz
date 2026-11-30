# JerseyTZ

Premium football apparel storefront for Tanzania.

## Design direction
White editorial storefront, black typography, photography-led campaigns, four-column desktop product grids, two-column mobile grids, minimal product cards, photographic collections. Reference: supplied Football Line Co homepage and shopping-flow video.

## Roadmap
1. Next.js App Router storefront and responsive homepage.
2. Catalogue, filters, search and product details.
3. Cart, checkout and delivery.
4. Customer accounts, wishlist, orders and reviews.
5. Inventory administration and local payment integration.

Use TZS pricing, clearly labelled demonstration inventory until real stock is connected, and licensed product imagery. Never claim authenticity without verification.

## Supporting pages and launch configuration

- The public support and editorial routes are listed in `lib/support/metadata.ts`. Set `NEXT_PUBLIC_SITE_URL` to the confirmed public origin at build time to enable absolute canonical URLs, Open Graph URLs and the public sitemap.
- Add verified email, telephone or WhatsApp channels in `lib/storefront-config.ts`. The contact form currently validates locally and transmits nothing. Connect a server implementation of `ContactService` in `lib/support/contact-service.ts` before enabling sending. Define access, retention and rate limits with the service.
- Business-approved delivery coverage, rates, processing and delivery estimates, returns, exchanges, payment methods, FAQ and policy text belong in `lib/support/content.ts`. Confirm the business identity, hosting and retention disclosures before publishing Privacy and Terms. For review in Tanzania, see the [Personal Data Protection Act](https://oagmis.oag.go.tz/portal/acts/237) and the [Fair Competition Commission legal framework](https://www.fcc.go.tz/en/legal-framework).
- Add sourced brand and edition charts in `lib/sizing.ts`. The size guide currently shows measurement instructions for adults and youths without numerical charts. To enable New Arrivals, flag verified products with `newArrival` or configure an arrival window and provide reliable release or creation dates. Retro and training collections depend on matching catalogue entries. Collection copy and imagery live in `lib/support/editorial.ts`.

## Administrative application

The store operations dashboard is a separate Next.js app in `admin/`, with its own dependencies and runtime. See [Admin setup](admin/README.md) for the local preview and its staff authorization boundary.
