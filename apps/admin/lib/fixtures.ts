import type { Attention, Dashboard, Fulfillment, InventoryVariant, Metric, OrderSummary, Payment, Range, RevenuePoint } from './dashboard.ts';
import { fixtureCatalogue } from './fixture-catalogue.ts';

const day = 86_400_000;
const anchor = Date.parse('2026-11-29');
const catalogue = fixtureCatalogue;
const customers = ['Amani M.', 'Neema K.', 'Juma H.', 'Zawadi L.', 'Imani P.', 'Hamisi B.', 'Rehema S.', 'Salim A.', 'Tulia N.', 'Asha R.', 'Bakari O.', 'Nuru D.'];
const fulfillment = ['delivered', 'shipped', 'processing', 'ready', 'delivered', 'personalizing', 'unfulfilled'] satisfies Fulfillment[];
const paymentStates: readonly Payment[] = ['paid', 'pending', 'review', 'cancelled'];
const fulfillmentStates: readonly Fulfillment[] = ['unfulfilled', 'processing', 'personalizing', 'ready', 'shipped', 'delivered', 'cancelled'];
const lowStockThreshold = 4;

type FixtureOrder = OrderSummary & { product: typeof catalogue[number]; customerId: number };
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

function sampleOrders(start: number, end: number): FixtureOrder[] {
  const orders: FixtureOrder[] = [];
  for (let time = start; time <= end; time += day) {
    const age = Math.round((anchor - time) / day);
    const pattern = [4, 6, 3, 7, 5, 2, 4, 7, 4, 5, 1, 3, 6, 3, 4, 5, 2];
    const count = Math.max(0, pattern[age % pattern.length] - Math.floor(age / 30) % 4);
    for (let index = 0; index < count; index++) {
      const seed = age * 11 + index;
      const product = catalogue[(age * 3 + index * 5 + Math.floor(age / 3)) % catalogue.length];
      const customerId = (seed * 7 + Math.floor(age / 3)) % Math.max(46, 120 - Math.floor(age / 3));
      const items = seed % 7 === 0 ? 3 : seed % 4 === 0 ? 2 : 1;
      const payment: Payment = seed % 19 === 7 ? 'cancelled' : seed % 13 === 8 && age < 16 ? 'review' : seed % 9 === 3 && age < 10 ? 'pending' : 'paid';
      const stage: Fulfillment = payment === 'cancelled' ? 'cancelled' : payment !== 'paid' ? 'unfulfilled' :
        age < 2 ? (['unfulfilled', 'processing', 'ready'] as const)[seed % 3] : age > 19 ? 'delivered' : fulfillment[seed % fulfillment.length];
      orders.push({
        reference: `JTZ-P-${(10000 - age * 8 + index).toString()}`, date: iso(time), product, customerId,
        customer: customers[customerId % customers.length], items, total: product.price * items, payment, fulfillment: stage,
      });
    }
  }
  return orders;
}

const stock: readonly InventoryVariant[] = catalogue.flatMap((product, productIndex) =>
  ['S', 'M', 'L', 'XL', 'XXL'].map((size, sizeIndex) => {
    const index = productIndex * 5 + sizeIndex;
    return {
      productId: product.id, sku: `PREVIEW-${product.id.toUpperCase()}-${size}`, size, edition: product.edition,
      colour: 'Home kit', available: index % 11 === 0 ? 0 : index % 6 === 0 ? 3 : 7 + (index * 7) % 20,
      reserved: index % 3,
    };
  }));

function metric(value: number, previous: number): Metric {
  return { value, previous, change: previous === 0 ? null : (value - previous) / previous };
}

function totals(orders: readonly FixtureOrder[]) {
  const paid = orders.filter(order => order.payment === 'paid');
  const revenue = paid.reduce((sum, order) => sum + order.total, 0);
  return {
    revenue, orders: orders.length, average: paid.length ? revenue / paid.length : 0,
    customers: new Set(orders.map(order => order.customerId)).size,
  };
}

function revenueSeries(range: Range, start: number, end: number, orders: readonly FixtureOrder[]): RevenuePoint[] {
  const buckets: RevenuePoint[] = [];
  for (let cursor = start; cursor <= end;) {
    const date = new Date(cursor);
    const next = range.aggregation === 'month' ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) :
      cursor + (range.aggregation === 'week' ? 7 : 1) * day;
    const first = iso(cursor);
    const last = iso(Math.min(next - day, end));
    const revenue = orders.reduce((sum, order) =>
      order.date >= first && order.date <= last && order.payment === 'paid' ? sum + order.total : sum, 0);
    buckets.push({ start: first, end: last, revenue });
    cursor = next;
  }
  return buckets;
}

export function fixtureDashboard(range: Range): Dashboard {
  const start = anchor - (range.days - 1) * day;
  const previousStart = start - range.days * day;
  const orders = sampleOrders(start, anchor);
  const current = totals(orders);
  const previous = totals(sampleOrders(previousStart, start - day));
  const payments = paymentStates.map(status => ({ status, count: orders.filter(order => order.payment === status).length }));
  const fulfillmentTotals = fulfillmentStates.map(status => ({
    status, count: orders.filter(order => order.payment === 'paid' && order.fulfillment === status).length,
  }));
  const products = catalogue.map(product => {
    const matched = orders.filter(order => order.payment === 'paid' && order.product.id === product.id);
    return {
      id: product.id, name: product.name, season: product.season, edition: product.edition,
      units: matched.reduce((sum, order) => sum + order.items, 0), revenue: matched.reduce((sum, order) => sum + order.total, 0),
    };
  }).filter(product => product.units > 0).sort((a, b) => b.units - a.units || b.revenue - a.revenue);
  const inventory = {
    activeProducts: new Set(stock.map(row => row.productId)).size,
    availableUnits: stock.reduce((sum, row) => sum + row.available, 0),
    lowStock: stock.filter(row => row.available > 0 && row.available < lowStockThreshold).length,
    outOfStock: stock.filter(row => row.available === 0).length,
    asOf: iso(anchor),
  };
  const attention: readonly Attention[] = [
    { id: 'processing', title: 'Orders awaiting processing', description: 'Paid orders ready to prepare', severity: 'notice', count: orders.filter(order => order.payment === 'paid' && order.fulfillment === 'unfulfilled').length },
    { id: 'payment', title: 'Payments to review', description: 'Orders with an unresolved payment', severity: 'review', count: orders.filter(order => order.payment === 'review').length },
    { id: 'low-stock', title: 'Low-stock variants', description: 'Fewer than four units available', severity: 'notice', count: inventory.lowStock },
    { id: 'out-of-stock', title: 'Out-of-stock variants', description: 'No units available to sell', severity: 'review', count: inventory.outOfStock },
    { id: 'personalization', title: 'Personalization in progress', description: 'Printing jobs still open', severity: 'notice', count: orders.filter(order => order.fulfillment === 'personalizing').length },
  ];
  return {
    source: 'preview', currency: 'TZS', range, period: { start: iso(start), end: iso(anchor) },
    comparison: { start: iso(previousStart), end: iso(start - day) },
    metrics: {
      revenue: metric(current.revenue, previous.revenue), orders: metric(current.orders, previous.orders),
      average: metric(current.average, previous.average), customers: metric(current.customers, previous.customers),
    },
    revenue: revenueSeries(range, start, anchor, orders), payments, fulfillment: fulfillmentTotals,
    orders: orders.slice().reverse().slice(0, 6).map(({ reference, customer, date, items, total, payment, fulfillment }) => (
      { reference, customer, date, items, total, payment, fulfillment }
    )),
    products: products.slice(0, 5), inventory, attention,
  };
}
