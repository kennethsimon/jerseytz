# JerseyTZ Admin

A separate Next.js application for store operations. It has its own dependencies, environment, and build. The storefront continues to run from the repository root.

```sh
cd admin
npm ci
npm run preview:photos
JERSEYTZ_ADMIN_PREVIEW=1 npm run dev
```

Open http://127.0.0.1:3001/admin. The optional photo command copies local storefront reference images into an ignored preview directory. The files are served through the same development-only guard as the dashboard. Without them the dashboard uses product icons. The app builds without access to the parent directory.

The preview binds to loopback. An explicit `JERSEYTZ_ADMIN_PREVIEW=1` and Next.js development mode are both required. Production requests to the admin return HTTP 404 even when the flag is set. `JERSEYTZ_ADMIN_FIXTURES=0` lets you inspect unavailable states in the enabled preview. Set `JERSEYTZ_STOREFRONT_URL` if the storefront runs at a different origin. The default is http://127.0.0.1:3000.

## Data and staff access

The isolated fixture provider derives the KPI comparisons, revenue, recent orders, product ranking and attention counts from a fixed illustrative order history. Inventory is a separate preview snapshot at the variant level. Dates are inclusive business dates. Revenue and average order value count paid orders. Total customers counts distinct customers who ordered during the selected period. The fixture catalogue contains only the storefront identities and sample prices needed by the preview.

Before enabling production, implement the `StaffAuthentication` and `DashboardService` interfaces with a server-verified staff session. Enforce permissions on each page, data request and future mutation. Customer sign-in confers no staff permissions. Live provider failures must surface as unavailable or errors. The fixture path must stay development-only. Search, notifications and the remaining modules are planned destinations. There is no production back end or deployment configuration.

```sh
npm run typecheck
npm test
npm run build
```
