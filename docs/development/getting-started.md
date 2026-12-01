# Getting Started (Developer Onboarding)

## 1. Prerequisites

- **Node.js:** `22.18.0+` Active LTS (`.nvmrc` specifies `22`).
- **Package Manager:** `pnpm@12.23.0` (`corepack enable` or `npm install -g pnpm@12.23.0`).
- **OS:** macOS, Linux, or WSL2.

Verify your environment:

```bash
node -v    # v22.x
pnpm -v    # 12.23.0+
```

## 2. Install Dependencies

From the repository root:

```bash
pnpm install --frozen-lockfile
```

## 3. Start Local Development

Run both the customer storefront and the administrative dashboard concurrently:

```bash
pnpm dev
```

| Application         | Local URL                     | Default Behaviour                                                                                                         |
| ------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Storefront**      | `http://127.0.0.1:3000`       | Renders live published catalogue, stock, discounts, and CMS sections from `<repo-root>/.dev-data/`                        |
| **Admin Dashboard** | `http://127.0.0.1:3001/admin` | Runs in explicit local development preview mode (`JERSEYTZ_ADMIN_PREVIEW=1`) with role switcher in top-right profile menu |

To run either application individually:

```bash
pnpm dev:storefront
pnpm dev:admin
```

## 4. Verify Your Local Setup

Before opening a pull request, run the full local quality gate:

```bash
pnpm check
```

To run browser E2E, responsive, and accessibility verification (install Chromium once first):

```bash
pnpm exec playwright install chromium
pnpm test:e2e
```

## 5. Common Troubleshooting

- **`404 Not Found` at `http://127.0.0.1:3001/admin`:** Ensure you started the admin app via `pnpm dev` or `pnpm dev:admin` (which sets `JERSEYTZ_ADMIN_PREVIEW=1`). Plain `next dev` without `JERSEYTZ_ADMIN_PREVIEW=1` intentionally fails closed with `404`.
- **`403 Invalid request origin` when testing API routes manually:** Mutating `POST`/`PUT` endpoints validate `Origin` against the target `Host`. Include `-H "Origin: http://127.0.0.1:3001"` when calling `/admin-api/*` via `curl`.
- **Resetting local development data:** Stop `pnpm dev` and remove `.dev-data/` (`rm -rf .dev-data`), or use **Settings → Maintenance / Data** inside `/admin/settings/data`. Fresh seed state is regenerated automatically on next read.
