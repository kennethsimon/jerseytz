# Phase 12.5.2 admin refinement

## Executive summary

The separate Next.js admin now uses JerseyTZ’s storefront typeface and brand colours with a white workspace, quieter surfaces and larger, more usable controls. The signed-in overview opens with verified catalogue and inventory figures, recent orders available to the signed-in staff member, and links filtered by the existing permissions. The development overview keeps its labeled preview data and puts the revenue chart and operational attention side by side. The navigation palette searches authorized destinations, and data tables remain horizontally scrollable within their own regions.

The implementation starts from clean `main` at `a2e31feb938ee7f8a0de6a5528f01249c3559fe0`. It affects `apps/admin`, its own Sonner dependency and the Playwright coverage. Storefront application files, API handlers, schema, provider integrations and business formulas are unchanged.

## Baseline and references

- The baseline loaded Inter through `next/font/local`, used 13px body text, 12px navigation and catalogue cells, 10px secondary metadata, 27px navigation rows and 34px controls. The expanded rail was 238px and the top bar 62px. Existing modules used catalogue, inventory, analytics, order and settings styles with some parallel control definitions.
- The original preview overview showed revenue, payments, inventory and attention. The authenticated overview showed real inventory figures and identity links. The new overview continues to respect that separation. There is no full-period live financial aggregate on this page.
- Next.js staff layout and settings services enforce staff auth and permission context. Route layouts, shared controls and client operational workspaces coexist with NestJS requests through the same staff backend. The preview shell relies on explicit development-only mode. Existing browser tests cover staff sign-in and MFA, route authorization and preview operations.
- The audit inspected production and preview route behavior, shared navigation, Date Range, chart focus and formatting, product lists, form field structure, disabled and loading states, drawer behavior, existing unsaved changes guards and the staff API client.

Public references informed the compact command interaction, grouped commerce navigation, financial chart hierarchy and restrained product typography. The implementation uses JerseyTZ’s own shell, permission model and retail brand. [Shopify](https://www.shopify.com/) · [Stripe](https://stripe.com/) · [Linear](https://linear.app/) · [Vercel](https://vercel.com/) · [Attio](https://attio.com/) · [Circleback](https://circleback.ai/) · [Figma](https://www.figma.com/)

## Design system

| Area | Implementation |
|---|---|
| Typography | The same locally hosted 400–800 Plus Jakarta Sans Latin variable WOFF2 and SIL OFL notice shipped by the storefront. Body 14px, labels and tables 13px, helper text and statuses 12px, headings 26–32px and KPI values 22–32px. Financial and inventory figures use tabular numerals. |
| Colour | White workspace, near-white sidebar, Near-black text and selective JerseyTZ red. Success, warning, informational and destructive tones share semantic tokens with visible status text. |
| Spacing and controls | 4, 8, 12, 16, 20, 24 and 32px spacing tokens. The standard rail is 252px. Its links use 36px rows and 18px icons. Shared controls are 38px before mobile overrides, with 7px corners and larger sign-in controls. |
| Tables | Consistent headers, row spacing, metadata and selection treatment. Existing sort state, filters, selection, actions and pagination keep the same contract. Wide tables contain scroll and focus within their region. |
| Forms | Existing labels, input structure and validation preserved. Shared widths, control height, borders and invalid styles apply across editors. The login error is associated with both credential inputs. |
| Overlays and feedback | Native dialogs, a scoped modal hook for confirmation, inventory drawers and media picker, a visible keyboard path and focus restoration. Sonner provides a single visible toast, stable IDs and semantic variants. Existing inline errors stay near their associated operation. |
| Motion | 150ms hover, 220ms sidebar and group transitions and 260ms overlay transitions. Backdrops fade while dialog panels translate by a few pixels. CSS and native dialogs cover these interactions without adding a Motion runtime. Reduced motion switches the movement off. |

## Route inventory and screen improvements

The visual sweep directly inspected these 23 routes at 1440, 1024 and 390px. Playwright additionally exercised live order detail, staff MFA, staff invitations, role editing, catalogue publishing, inventory receiving and protected production routes.

| Routes | Changes |
|---|---|
| `/admin` | Preview chart and operational attention promoted ahead of the order table. Chart offers the underlying date and revenue table. Authenticated view offers inventory metrics, recent orders and permission-filtered operations. |
| `/admin/products`, `/admin/products/new`, `/admin/collections` | Shared table density, type hierarchy, search, labels, controls and modal defaults. |
| `/admin/inventory`, `/admin/inventory/movements` | Scroll containment, tabular figures, shared form styling and a native inventory drawer with focus restoration. |
| `/admin/orders`, `/admin/personalization`, `/admin/fulfillment` | Shared order controls, status pills and responsive table treatment. Successful live operations use a single status toast and failures stay inline. Existing action permissions and live order detail layout remain in place. |
| `/admin/customers`, `/admin/payments`, `/admin/payments/refunds`, `/admin/delivery` | Shared workspace hierarchy, filters, table controls and badges. Live pending states and operational links remain honest about backend availability. |
| `/admin/discounts`, `/admin/marketing`, `/admin/storefront/homepage` | Shared forms and table design. The CMS media picker uses a native modal with Escape and returns focus. |
| `/admin/analytics`, `/admin/reports` | More readable figures, panels and control sizes. Existing reporting and export logic preserved. |
| `/admin/settings`, `/admin/settings/staff`, `/admin/settings/roles`, `/admin/settings/activity` | Consistent header, panel and control styling. Existing state, invitations, policy editor, permissions and audit visibility remain. |
| `/admin/login` | Matching wordmark and typography, readable credentials form, larger submit control and accessible error association. |

The route scan found 127 page files. Detailed workspaces that were not individually redesigned inherit the shell and shared styling. This includes customer and payment detail pages, exports and long-tail settings screens. Their underlying workflows remain unchanged.

## Interaction and security

- Cmd or Ctrl+K opens a 600px max-width command palette. It skips text entry controls and other open dialogs. Search maintains native focus and supports Arrow Up, Arrow Down, Enter, Escape and result-count announcements. The palette filters its authorized navigation list and has no global catalog or customer search.
- The active sidebar group stays open, while other groups and the desktop rail can collapse. The existing stored rail preference is preserved. The mobile drawer retains actual destinations and focus restoration.
- Drawer and modal changes keep the existing open, cancel, mutation and success callbacks. They do not change validation, confirmation, concurrency or editor save rules. State is only announced as saved after the API returns success.
- The live overview uses existing API authorization and intersection with staff permissions. Orders are limited by the existing staff scope on the backend. Dates and totals come from stored records. It displays no live full-period revenue or refund aggregates. The preview chart continues to use the established, explicitly labeled preview fixtures.

## Visual evidence

The [comparison gallery](/tmp/jerseytz-1252/comparisons.html) pairs the 23 preview views at 1440, 1024 and 390px. It includes successful palette captures, responsive order detail from the isolated signed-in test and route timing JSON. The baseline mobile icon hid its accessible label. The screenshot driver opened that existing control by its CSS selector. No interaction video was recorded.

## Performance

Single-run, local Chrome development measurements at loopback. Both captures used the same preview data directory and widths, waited for the chart, and had warm resource caches from checking the detail-route entry pages. Warm-up, data streaming and local compilation affect the measured LCP, so these values are observations rather than production guarantees.

| Viewport | LCP before → after | CLS before → after | JS transfer before → after | WOFF2 transfer before → after |
|---:|---:|---:|---:|---:|
| 1440px | 416 → 220 ms | 0.00001 → 0.00001 | 43,299 → 45,174 B | 28,656 → 28,656 B |
| 1024px | 196 → 192 ms | 0.00000 → 0.00002 | 43,299 → 45,174 B | 28,656 → 28,656 B |
| 390px | 196 → 180 ms | 0.00000 → 0.00000 | 43,299 → 45,174 B | 28,656 → 28,656 B |

The selected font file is 27,348 bytes. The sampled warm navigation transferred 1,875 more JS bytes. This includes changed interactive admin code and does not represent a full first-load bundle. The comparison does not isolate Sonner’s production cost or measure field INP, hydration timing, service latency or long tasks.

## Design quality assessment

| Category | Weight | Before → after | Evidence |
|---|---:|---:|---|
| Typography | 15% | 7.1 → 8.9 | Shared font and role scale, readable navigation and metadata. |
| Visual hierarchy | 15% | 6.9 → 8.8 | Live workflows and recent orders, preview chart aligned with attention. |
| Layout and composition | 15% | 7.0 → 8.7 | Calmer surfaces, expanded controls and mapped responsive layouts. |
| Tables and forms | 15% | 7.2 → 8.6 | Scroll containment, stable table semantics and consistent field styles. |
| Component consistency | 10% | 6.9 → 8.7 | Shared tokens, controls and dialog behavior across existing modules. |
| Data visualization | 10% | 7.3 → 8.4 | Focusable trend chart and accessible values. Live aggregate comparisons remain unavailable. |
| Motion and interactions | 10% | 6.8 → 8.8 | Keyboard palette, active navigation, modal transitions and reduced motion. |
| Feedback and recovery | 5% | 6.8 → 8.2 | Scoped feedback API, inline failures and generic retry boundary. |
| Accessibility and responsiveness | 5% | 7.0 → 8.8 | Evidence from screenshot, focus and overflow checks. |

The weighted review estimates are **7.0 → 8.7 / 10**. The 9/10 target remains open. The main gaps are long-tail editor consistency, visual and keyboard review of every authenticated financial/customer detail workflow, and production interaction metrics.

## Limitations and Phase 12.6 readiness

The design pass provides a base for Phase 12.6 without changing the integration roadmap. Live payment, refunds, CRM, marketing, content editing and aggregate analytics still depend on their own backend phases where they were previously deferred. The phase did not add provider data, chart domain behavior, mock business metrics or new financial workflows. Density and advanced table functions stay on the screens that already supported them. Manual assistive technology and full per-field coverage of all 127 routes remain open.

## Verification

| Check | Result |
|---|---|
| `pnpm lint` | Exit 0 and workspace boundaries passed. Three existing storefront hook warnings remain. |
| `pnpm format:check` | Exit 0. |
| `pnpm typecheck` | Exit 0 across the workspace. |
| `pnpm test:admin` | Exit 0, 37 tests passed. |
| `pnpm build:admin` | Exit 0, production build completed. |
| Responsive route sweep | Eight representative routes at 390, 430, 768, 1024, 1280, 1440 and 1920px. All 56 page loads returned 200 and fit the viewport. The 23-route screenshot audit also recorded no overflow at its three widths. |
| Axe and manual keyboard checks | No violations in the tagged axe sample on overview, products, inventory and sign-in. Manual palette checks covered opening, typing, arrow navigation, Escape and Enter. Reduced-motion Playwright coverage includes mobile drawer focus restoration. |
| `pnpm test:e2e` | Exit 0, 24 passed and two intentional preview skips. The last run used a fresh isolated database on the local PostgreSQL server after the host reached its shared-memory limit for temporary clusters. The suite verified authenticated live views, staff permissions, CMS sync, the three new dashboard cases and storefront commerce regressions. |
