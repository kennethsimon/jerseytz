import type { AnalyticsDataset } from './engine.ts';

export type FilterOptionSet = {
  products?: readonly { id: string; label: string }[];
  categories?: readonly { id: string; label: string }[];
  collections?: readonly { id: string; label: string }[];
  teams?: readonly { id: string; label: string }[];
  leagues?: readonly { id: string; label: string }[];
  brands?: readonly { id: string; label: string }[];
  sizes?: readonly string[];
  seasons?: readonly string[];
  sources?: readonly string[];
  segments?: readonly { id: string; label: string }[];
  regions?: readonly string[];
  locations?: readonly { id: string; label: string }[];
  paymentMethods?: readonly string[];
};

export function buildFilterOptions(data: AnalyticsDataset): FilterOptionSet {
  const sizes = [...new Set(data.catalogue.products.flatMap(p => p.variants.map(v => v.size)))];
  const seasons = [...new Set(data.catalogue.products.map(p => p.season).filter(Boolean))];
  const orderRegions = data.orders.orders.map(o => o.address.region).filter(Boolean);
  const zoneRegions = data.delivery.zones.flatMap(z => z.regions).filter(Boolean);
  const regions = [...new Set([...zoneRegions, ...orderRegions])].sort((a, b) =>
    a.localeCompare(b),
  );
  const paymentMethods = [
    ...new Set([
      ...data.payments.settings.methods.map(m => m.id),
      ...data.payments.transactions.map(t => t.method),
    ]),
  ];

  return {
    products: data.catalogue.products.map(p => ({ id: p.id, label: p.name })),
    categories: [
      { id: 'club', label: 'Club jerseys' },
      { id: 'national', label: 'National team jerseys' },
      { id: 'retro', label: 'Retro jerseys' },
      { id: 'training', label: 'Training & lifestyle' },
    ],
    collections: data.catalogue.collections.map(c => ({ id: c.id, label: c.name })),
    teams: data.catalogue.teams.map(t => ({ id: t.id, label: t.name })),
    leagues: data.catalogue.leagues.map(l => ({ id: l.id, label: l.name })),
    brands: data.catalogue.brands.map(b => ({ id: b.id, label: b.name })),
    sizes,
    seasons,
    sources: ['storefront', 'admin-manual', 'whatsapp'],
    segments: data.customers.segments.map(s => ({ id: s.id, label: s.name })),
    regions,
    locations: data.inventory.locations.map(l => ({ id: l.id, label: l.name })),
    paymentMethods,
  };
}
