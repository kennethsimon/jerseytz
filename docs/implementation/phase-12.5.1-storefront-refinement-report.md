# Phase 12.5.1 storefront refinement

## Executive summary

JerseyTZ now uses a sentence-case editorial type scale, quieter shopping controls and more consistent feedback. Product photography, crests, CMS sections, routes, authentication, analytics, pricing and payment rules are preserved. Search and shopping drawers continue to use native dialogs. The storefront adds one client-side dependency, Sonner, for wishlist feedback. Cart success continues to use the bag drawer as its primary confirmation.

## Baseline and scope

This branch started from fetched `origin/main` at `1389d0337e75448f756e67c6563dc8a106b5903b`. The original workspace had 23 tracked changes and three untracked admin components from a separate restoration pass. Those edits were left in the original workspace and excluded from this branch’s commits. A clean worktree verifies the committed changes independently.

The storefront is a Next.js App Router application. The root layout uses local variable fonts, fetches the catalogue and CMS on the server, and provides the client shell, image manifest, bag and wishlist. Route components compose shared home, product, search, account, checkout, order and support components. Live commerce calls go through the existing storefront proxy to NestJS. Local search is synchronous and uses the published catalogue. Development fixtures and production authorization remain separate.

| Existing route group | Pages reviewed |
|---|---|
| Discovery | `/`, `/shop/[[...segments]]`, `/search`, `/products/[slug]` |
| Shopping | `/bag`, `/wishlist`, `/checkout`, `/checkout/payment`, `/checkout/placed/[id]`, `/checkout/payment/status/[reference]` |
| Orders | `/track-order`, `/track-order/[reference]`, `/order-confirmation/[reference]`, `/order/confirmation/[reference]` |
| Customer | `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify`, `/account/[[...segments]]` |
| Editorial and help | `/[page]` resolves configured help, support and editorial routes. Unmatched paths fall through to the existing branded recovery view. |
| Explicit development previews | `/dev/account/[[...segments]]`, `/dev/auth/[screen]`, `/dev/post-checkout/[screen]` |

The prior UI used Inter and Inter Tight, a 14px body, uppercase headings at weights around 760–850, a 150ms search entrance, underline-only navigation and basic image scaling. Forms already had field labels and local validation, and the commerce flow already reconciled failed cart writes. Native dialog focus and the existing retry boundary were retained. Most loading experiences used status copy. The phase adds a catalogue skeleton where image reservation helps.

The original CSS files are `globals`, `search`, `shop`, `product`, `shopping`, `support`, `checkout`, `post-checkout`, `auth` and `account`. The audit covered shared imagery, form fields, alert regions, focus states, scroll locks, Next.js route recovery, the API proxy and existing Vitest and Playwright coverage. Existing component breakpoints include 700px for search and content stacking and 820px for checkout summary behavior.

## Typography research

Chromium measured the live Circleback homepage at 390px and 1440px. Chrome DevTools Protocol reported the rendered hero font as **Plus Jakarta Sans**, PostScript name `PlusJakartaSans-Regular_Bold`. Its computed stack includes Plus Jakarta Sans, its fallback, UI sans-serif and sans-serif. The global body default uses a system stack at 16px/24px and weight 450. The inspected hero and supporting line use the custom font. The computed font variation setting was `normal`, with a variable WOFF2 request served by Circleback’s `/_next/static/immutable/media/` path. [Circleback homepage](https://circleback.ai/)

| Element | 390px | 1440px |
|---|---|---|
| Hero | 48px / 52.8px, 700, −1.632px tracking | 82px / 82px, 700, −2.788px tracking |
| First section heading | 30px / 33px, 700, −0.75px tracking | 40px / 40px, 700, −1px tracking |
| Hero supporting line | 20px / 28px, 600, −0.2px tracking | Same |
| Casing | None in computed text transform | Same |

The local desktop and mobile specimens render the same JerseyTZ headline, headings, nav, product detail, TZS price, button, checkout label, validation and account text in Plus Jakarta Sans, Geist, Manrope, DM Sans, Inter and Inter Tight. Geist gave tight UI rhythm, Manrope opened up the lettering, DM Sans looked softer, Inter set the baseline, and Inter Tight condensed display copy. Plus Jakarta Sans gave the hero and UI a consistent voice at 400–650 without reducing legibility. JerseyTZ’s wordmark still uses its existing Inter Tight face. The selected Latin variable WOFF2 came from Google Fonts and ships with the upstream SIL Open Font License. [Plus Jakarta Sans upstream](https://github.com/tokotype/PlusJakartaSans) · [Open Font License](https://github.com/google/fonts/blob/main/ofl/plusjakartasans/OFL.txt)

Linear, Nike, Aimé Leon Dore, Apple and COS were consulted for interaction restraint, product-first composition and hierarchy. The supplied Football Line hostname failed DNS resolution and the intended original could not be verified. [Linear](https://linear.app/) · [Nike](https://www.nike.com/) · [Aimé Leon Dore](https://www.aimeleondore.com/) · [Apple](https://www.apple.com/) · [COS](https://www.cos.com/)

## Design and interaction system

- `app/styles/tokens.css` centralizes the existing red, ink and white brand colours, neutrals, semantic status colours, spacing, radius, focus, easing and durations. Body reduces to 15px on narrow screens and grows to 16px. The role scale includes 38–80px display, 30–52px page, 23–36px section and 26–40px product. Weights are 400 body, 500 navigation, 600 actions and 650 headings.
- Spacing tokens use 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80 and 96px. The viewport gutter starts at 16px. Small controls use 4px corners, primary controls 6px and overlays 10px. Primary commerce actions remain black. Lucide navigation glyphs retain their existing roughly 21px size and 1.65px stroke.
- CSS uses 90ms presses, 150ms small transitions, 220ms state changes, 300ms overlays and 420ms editorial transitions, with standard, enter and exit easing curves defined in the tokens. Image hover affects hover-capable devices. Native dialogs keep Escape, focus restoration and modal scroll locking.
- Sonner 2.0.8 centralizes success, error, warning, info and loading variants with stable IDs, a dismiss control and one visible notification. The wishlist emits success after the server confirms a write, or immediately for the existing guest list. Failed authenticated writes keep the last verified list. Product validation stays inline. Cart connection errors are distinct from stock validation and a failed write cannot trigger the bag confirmation.
- The safe commerce error mapper covers connection failures, rate limiting, session errors, stale quotes, inventory conflicts, validation and service failures. Unknown errors use safe recovery copy. Provider state is never inferred from animation or network arrival.

| Surface | Refinement |
|---|---|
| Home and footer | CMS imagery and section order preserved. Hero hierarchy, typography, CTA alignment and measured entrance refined. Collection, campaign, brand and footer headings use the shared typography. |
| Header and mobile navigation | Active underline, rotating chevron, restrained dropdown surface, bag count motion, icon hover and drawer safe areas. |
| Search | Native dialog with an animated entry and exit, refined input, query-state transitions, clear and close controls, result-count announcements and an unavailable-data state. Existing recent, team, league, brand and collection suggestions are preserved. |
| Shop, collections and product cards | Consistent typography and prices in the existing shared cards. Subtle hover, filter-chip motion, mobile filter drawer and catalogue skeleton. |
| Product details | Readable headline and price, restrained thumbnail and size transitions, existing personalization gallery and validation, and a guarded adding state that preserves the bag drawer confirmation. |
| Bag and wishlist | Cleaner notices, buttons and controls, a primary Checkout link in the bag drawer, and status feedback for real wishlist mutations. |
| Checkout, payment and orders | Form fields, order summaries, titles, amounts, status panels and confirmation motion refined. Existing ownership, quotes, totals and outcomes remain authoritative. |
| Authentication, account and support | Sentence-case typography, shared field sizing and form treatment, and refinement of account and support titles, recovery pages and controls. |

## Evidence and limitations

Development previews rendered confirmed, processing, unknown and unpaid payment states using existing fixtures. The verified unknown state offered a status-check action and no new payment attempt. Fetched main contains Phase 12.4, so this phase has no Phase 12.5 gateway to verify live. Provider integration, refunds, and customer ownership rules are preserved. Native CSS and Web Animations API cover the implemented motion. Motion for React was evaluated and omitted because these interactions did not require a second animation runtime.

The responsive sweep checks eleven public routes across 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920px. Chromium and axe are samples of browser behavior, and the results do not certify WCAG conformance. The public `/account` capture on the local stack redirects correctly to login. Authenticated account behavior is covered by the isolated customer journey rather than by that screenshot. Coverage does not include every authenticated subpage, provider state, device keyboard or assistive technology. Component-local loading remains on pages where rebuilding loading states would duplicate existing behavior. Nonessential scroll animations and secondary product-image fetching were omitted.

Before-and-after captures, the font specimens and local observations are included in a local comparison gallery. Large screenshot files are excluded from Git. No interaction video was recorded.

## Performance

Local Chromium development traces used the same loopback stack, viewport sizes and catalogue state after warm-up. The home navigation starts a fresh context at each width. The captured values are single-run lab observations from the browser resource timing and performance observers.

| Width | LCP before → after | CLS before → after | JavaScript transfer before → after | WOFF2 transfer before → after | Image transfer before → after |
|---:|---:|---:|---:|---:|---:|
| 390px | 212 → 140 ms | 0.00 → 0.00 | 948,331 → 967,016 B | 162,348 → 83,976 B | 123,258 → 123,258 B |
| 768px | 132 → 124 ms | 0.00 → 0.00 | 948,331 → 967,016 B | 162,348 → 83,976 B | 138,892 → 138,892 B |
| 1440px | 112 → 132 ms | 0.00 → 0.00 | 948,331 → 967,016 B | 162,348 → 83,976 B | 300,226 → 300,226 B |

The new Latin font is 27,348 bytes and retains the existing wordmark font request. The home JavaScript increase reflects the combined development build change, including Sonner. This experiment did not isolate a production dependency byte delta or measure field INP, long tasks or hydration timing. LCP fluctuated between local runs and should be monitored in production.

## Visual quality assessment

These are design review estimates on the captured screens, using the requested weights. Representative dimensions are scored against specific evidence.

| Category | Weight | Before | After | Evidence |
|---|---:|---:|---:|---|
| Typography | 20% | 7.0 | 9.0 | Clearer hierarchy and CMS titles with the specimen-tested role scale. |
| Visual hierarchy | 15% | 7.5 | 8.8 | Lighter editorial headings and a clearer checkout action hierarchy. |
| Interaction design | 15% | 7.0 | 8.7 | Native search, drawer motion, dropdown focus and stable add-to-bag states. |
| Spacing and composition | 10% | 7.4 | 8.5 | Consistent form controls and balanced product spacing. |
| Component consistency | 10% | 7.2 | 8.7 | Shared visual primitives, cards and order amount typography. |
| Feedback and recovery | 10% | 6.8 | 8.5 | Distinct cart errors and deduplicated wishlist states. |
| Responsive design | 10% | 8.0 | 8.8 | No horizontal overflow in the public route sweep. |
| Accessibility | 5% | 7.8 | 8.8 | Keyboard and reduced motion checks plus repaired names for missing-image links. |
| Perceived performance | 5% | 7.8 | 8.2 | Smaller font transfer and catalogue skeleton, with a measured JS tradeoff. |

Weighted estimate **7.3 → 8.7 / 10**. The 9/10 target remains open, principally because device keyboard testing, full authenticated visual review and measured production interaction performance are incomplete.

## Visual comparison

Local artifact bundle entry point: `/tmp/jerseytz-1251/comparisons.html`. The `before` and `after` directories contain matching 390px, 768px and 1440px public views. The gallery also includes mobile filters, validation, bag drawer and payment fixtures, the desktop dropdown and the font specimens. `before/metrics.json` and `after/metrics.json` hold the measurement data.

| Screen | Before → after | Review notes |
|---|---:|---|
| Homepage | 7.5 → 8.9 | Hero hierarchy and CTA grouping improved while CMS order and photography stayed in place. |
| Search desktop | 7.3 → 9.0 | Clear field, concise grouped discovery and verified dismissal and focus handoff. |
| Search mobile | 7.2 → 8.9 | Full-screen layout and safe areas, with native modal behavior. Device keyboard review remains open. |
| Shop and collections | 7.6 → 8.7 | Editorial headings, card hierarchy, filter chip and drawer updates. |
| Product details | 7.3 → 8.8 | Clear size cues and a guarded add-to-bag state with explicit connection recovery. |
| Wishlist | 7.2 → 8.7 | Immediate saved state and status replacement on removal. |
| Bag and drawer | 7.2 → 8.7 | Clearer summary, quiet notices and distinct checkout and bag destinations. |
| Checkout | 7.5 → 8.6 | Calmer forms and totals. Full real-provider conversion remains outside this branch. |
| Payment and confirmation | 7.4 → 8.6 | Existing fixture states are visually distinct and the unresolved state offers safe recovery. |
| Sign-in and registration | 7.4 → 8.7 | More legible titles and aligned controls. Isolated registration and verification passed. |
| Account and support | 7.2 → 8.4 | Shared typography and focused recovery controls. Full authenticated visual coverage remains open. |

## Verification

| Command or procedure | Result |
|---|---|
| `pnpm lint` | Exit 0. Architecture boundary check passed. Three existing exhaustive-dependencies warnings remain. |
| `pnpm typecheck` | Exit 0 across the workspace. |
| `pnpm test:storefront` | Exit 0. Ten tests passed. |
| `pnpm build:storefront` and `pnpm build:admin` | Exit 0 in a clean verification worktree. |
| `pnpm test:photos` against isolated development and production storefronts | Exit 0 in both modes. The regular local API-backed preview did not render the same required retro collection as the isolated fixture, and the initial development check there failed. |
| `pnpm test:e2e` | Exit 0 in a clean worktree. 21 passed and two intentionally skipped in the preview project because they require live commerce. Tested customer registration and account security, staff authorization, CMS sync, search, navigation, wishlist feedback, mock network failure, cart, checkout, tracking and fail-closed production behavior. |
| Chromium + axe | No overflow across the nine widths sampled. Six targeted public screens reported zero WCAG-tagged axe violations. The clean-worktree suite found an accessible-name mismatch when images were absent. The product and bag links now include the fallback text in their accessible names and the full suite passed on rerun. |
| Local payment-state fixture check | Confirmed, processing, unknown and unpaid rendered at 390px. Unknown offered status checking without a second payment attempt. |

## Phase 12.6 readiness

The verified storefront branch is ready for review and provides a safe UI base for discounts, marketing and CMS work. The Phase 12.5 provider integration is a separate dependency for end-to-end payment and refund verification. The current branch preserves payment and pricing behavior from its base.
