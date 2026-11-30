export const ranges = [
  { id: '7d', label: 'Last 7 days', days: 7, aggregation: 'day' },
  { id: '30d', label: 'Last 30 days', days: 30, aggregation: 'day' },
  { id: '90d', label: 'Last 90 days', days: 90, aggregation: 'week' },
  { id: '365d', label: 'Last 365 days', days: 365, aggregation: 'month' },
] as const;

export type Range = typeof ranges[number];
export type Window = Readonly<{ start: string; end: string }>;
export type RevenuePoint = Readonly<Window & { revenue: number }>;
export type Metric = Readonly<{ value: number; previous: number; change: number | null }>;
export type Payment = 'pending' | 'paid' | 'review' | 'cancelled';
export type Fulfillment = 'unfulfilled' | 'processing' | 'personalizing' | 'ready' | 'shipped' | 'delivered' | 'cancelled';

export type OrderSummary = Readonly<{
  reference: string;
  customer: string;
  date: string;
  items: number;
  total: number;
  payment: Payment;
  fulfillment: Fulfillment;
  detailHref?: string;
}>;

export type ProductPerformance = Readonly<{
  id: string;
  name: string;
  season: string;
  edition: string;
  units: number;
  revenue: number;
  image?: string;
}>;

export type InventoryVariant = Readonly<{
  productId: string;
  size: string;
  edition: string;
  colour: string;
  sku: string;
  available: number;
  reserved: number;
}>;

export type InventoryHealth = Readonly<{
  activeProducts: number;
  availableUnits: number;
  lowStock: number;
  outOfStock: number;
  asOf: string;
}>;

export type Attention = Readonly<{
  id: string;
  title: string;
  description: string;
  severity: 'notice' | 'review';
  count: number;
  href?: string;
}>;

export type Dashboard = Readonly<{
  source: 'preview' | 'live';
  currency: 'TZS';
  range: Range;
  period: Window;
  comparison: Window;
  metrics: Readonly<Record<'revenue' | 'orders' | 'average' | 'customers', Metric>>;
  revenue: readonly RevenuePoint[];
  payments: readonly { status: Payment; count: number }[];
  fulfillment: readonly { status: Fulfillment; count: number }[];
  orders: readonly OrderSummary[];
  products: readonly ProductPerformance[];
  inventory: InventoryHealth;
  attention: readonly Attention[];
}>;

export function selectRange(id?: string | string[]): Range {
  return ranges.find(range => range.id === id) ?? ranges[1];
}
