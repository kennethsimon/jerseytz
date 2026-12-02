import Link from 'next/link';
import type { paths } from '@jerseytz/api-client/schema';
import { readBackendStaffAuthStage } from '../../lib/settings/server';
import { Section } from './Controls';

const labels = {
  publishedProducts: 'Published products',
  draftProducts: 'Draft products',
  verifiedAvailableStock: 'Verified available units',
  lowStockVariants: 'Low-stock variants',
  outOfStockVariants: 'Out-of-stock variants',
  pendingStockCounts: 'Pending stock counts',
  inTransitUnits: 'Units in transit',
} as const;
type Metrics = Record<keyof typeof labels, number>;

export async function OverviewInventory() {
  const auth = await readBackendStaffAuthStage();
  if (auth.stage !== 'full' || !auth.staff.permissions.includes('inventory.read')) return null;
  const path = '/api/v1/admin/overview/catalogue-inventory-metrics' satisfies keyof paths;
  const base = (
    process.env.INTERNAL_API_BASE_URL ||
    process.env.JERSEYTZ_API_URL ||
    'http://127.0.0.1:3002'
  ).replace(/\/$/, '');
  let metrics: Metrics | undefined;
  try {
    const response = await fetch(base + path, {
      headers: { Cookie: auth.cookieHeader },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) metrics = (await response.json()) as Metrics;
  } catch {
    /* Render the same unavailable state on transport failure. */
  }
  return (
    <Section
      title="Catalogue and stock"
      description="Inventory covers locations in your staff scope."
    >
      {metrics ? (
        <dl className="catalog-three admin-stock-kpis">
          {(Object.keys(labels) as (keyof Metrics)[]).map(key => (
            <div key={key}>
              <dt>{labels[key]}</dt>
              <dd>
                <strong>{metrics[key].toLocaleString('en-TZ')}</strong>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p role="status">Catalogue and inventory metrics are unavailable.</p>
      )}
      <Link className="catalog-link" href="/admin/inventory">
        View inventory
      </Link>
    </Section>
  );
}
