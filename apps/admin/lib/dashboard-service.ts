import 'server-only';
import { access } from 'node:fs/promises';
import { requireAdminPreview, type StaffSession } from './access';
import { catalogueDirectory, localRepository } from './catalogue/repository';
import type { Dashboard, Fulfillment, OrderSummary, Payment, Range } from './dashboard';
import { summarizeInventory } from './inventory/model';
import { localInventoryRepository } from './inventory/repository';
import { customerFullName, type AdminOrder } from './orders/model';
import { localOrdersRepository } from './orders/repository';
import { localCustomersRepository } from './customers/repository';
import { summarizePayments } from './payments/model';
import { localPaymentsRepository } from './payments/repository';
import { summarizeDelivery } from './delivery/model';
import { localDeliveryRepository } from './delivery/repository';
import { localDiscountsRepository } from './discounts/repository';
import { summarizeDiscounts } from './discounts/model';
import { localMarketingRepository } from './marketing/repository';
import { summarizeMarketing } from './marketing/model';
import { localStorefrontRepository } from './storefront/repository';
import { diagnoseStorefrontIssues } from './storefront/model';
import { buildFullAnalyticsReport } from './analytics/engine';
import { defaultAnalyticsFilters, eatDayEndMs, eatDayStartMs, type DateRangePreset } from './analytics/metrics';
import { previewPhotoPath } from './preview-photos';

export interface DashboardService {
  readOverview(staff: StaffSession, range: Range): Promise<Dashboard | null>;
}

function mapDashPayment(order: AdminOrder): Payment {
  if (order.status === 'cancelled') return 'cancelled';
  if (order.paymentStatus === 'paid') return 'paid';
  if (order.paymentStatus === 'under-review' || order.paymentStatus === 'failed') return 'review';
  return 'pending';
}

function mapDashFulfillment(order: AdminOrder): Fulfillment {
  if (order.status === 'cancelled') return 'cancelled';
  if (order.fulfillmentStatus === 'delivered') return 'delivered';
  if (order.fulfillmentStatus === 'dispatched') return 'shipped';
  if (order.fulfillmentStatus === 'ready-to-dispatch') return 'ready';
  if (['in-progress', 'quality-check', 'rework-required'].includes(order.personalizationStatus)) return 'personalizing';
  if (order.fulfillmentStatus === 'processing' || order.fulfillmentStatus === 'partially-fulfilled') return 'processing';
  return 'unfulfilled';
}

export async function readPreviewOverview(range: Range): Promise<Dashboard | null> {
  requireAdminPreview('dashboard:read');
  if (process.env.JERSEYTZ_ADMIN_FIXTURES === '0') return null;
  const { fixtureDashboard } = await import('./fixtures');
  const overview = fixtureDashboard(range);
  const products = await Promise.all(overview.products.map(async product => {
    try {
      await access(previewPhotoPath(product.id));
      return { ...product, image: `/admin/preview-photos/${product.id}` };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return product;
    }
  }));

  const dir = catalogueDirectory(process.cwd());
  const [catalogue, ordersState, customersState, paymentsState, deliveryState, discountsState, marketingState, storefrontState] = await Promise.all([
    localRepository(dir).read(),
    localOrdersRepository(dir).read(),
    localCustomersRepository(dir).read(),
    localPaymentsRepository(dir).read(),
    localDeliveryRepository(dir).read(),
    localDiscountsRepository(dir).read(),
    localMarketingRepository(dir).read(),
    localStorefrontRepository(dir).read(),
  ]);
  const invState = await localInventoryRepository(dir).read(catalogue);
  const sharedInv = summarizeInventory(catalogue, invState);

  const inventory = sharedInv.hasVerifiedStock
    ? {
        activeProducts: sharedInv.activeProducts,
        availableUnits: sharedInv.availableUnits,
        lowStock: sharedInv.lowStockCount,
        outOfStock: sharedInv.outOfStockCount,
        asOf: new Date().toISOString().slice(0, 10),
      }
    : overview.inventory;

  const hasLiveOrders = ordersState.orders.length > 0;
  let orders: readonly OrderSummary[] = overview.orders;
  let metrics = overview.metrics;
  let payments = overview.payments;
  let fulfillment = overview.fulfillment;
  let period = overview.period;
  let comparison = overview.comparison;
  let revenueSeries = overview.revenue;
  let topProducts = products;

  if (hasLiveOrders) {
    // Use the centralized analytics engine so Overview and /admin/analytics always produce identical totals for identical ranges.
    const analyticsFilters = {
      ...defaultAnalyticsFilters(),
      preset: range.id as DateRangePreset,
      granularity: range.aggregation,
    };
    const report = buildFullAnalyticsReport(
      {
        catalogue,
        inventory: invState,
        orders: ordersState,
        customers: customersState,
        payments: paymentsState,
        delivery: deliveryState,
        discounts: discountsState,
        marketing: marketingState,
        storefront: storefrontState,
      },
      analyticsFilters,
    );

    period = { start: report.window.startYmd, end: report.window.endYmd };
    comparison = report.window.comparison
      ? { start: report.window.comparison.startYmd, end: report.window.comparison.endYmd }
      : overview.comparison;

    const toDashMetric = (m: { value: number | null; previous: number | null; changePct: number | null }) => ({
      value: m.value ?? 0,
      previous: m.previous ?? 0,
      change: m.changePct !== null ? m.changePct / 100 : null,
    });

    metrics = {
      revenue: toDashMetric(report.kpis.netSales),
      orders: toDashMetric(report.kpis.ordersCount),
      average: toDashMetric(report.kpis.aov),
      customers: toDashMetric(report.kpis.purchasingCustomers),
    };

    revenueSeries = report.timeSeries.map(pt => ({
      start: pt.startYmd,
      end: pt.endYmd,
      revenue: pt.netSales,
    }));

    const startMs = eatDayStartMs(report.window.startYmd);
    const endMs = eatDayEndMs(report.window.endYmd);
    const activeOrdersInRange = ordersState.orders.filter(o => {
      if (o.status === 'archived') return false;
      const t = Date.parse(o.createdAt);
      return !Number.isNaN(t) && t >= startMs && t <= endMs;
    });
    const paidOrdersInRange = activeOrdersInRange.filter(o => o.paymentStatus === 'paid' && o.status !== 'cancelled');

    const paymentStatuses: readonly Payment[] = ['paid', 'pending', 'review', 'cancelled'];
    payments = paymentStatuses.map(status => ({ status, count: activeOrdersInRange.filter(o => mapDashPayment(o) === status).length }));
    const fulStatuses: readonly Fulfillment[] = ['unfulfilled', 'processing', 'personalizing', 'ready', 'shipped', 'delivered', 'cancelled'];
    fulfillment = fulStatuses.map(status => ({ status, count: paidOrdersInRange.filter(o => mapDashFulfillment(o) === status).length }));

    orders = ordersState.orders
      .filter(o => o.status !== 'archived')
      .slice(0, 6)
      .map(o => ({
        reference: o.reference,
        customer: customerFullName(o.customer),
        date: o.createdAt.slice(0, 10),
        items: o.items.reduce((s, i) => s + i.quantity, 0),
        total: o.total,
        payment: mapDashPayment(o),
        fulfillment: mapDashFulfillment(o),
        detailHref: `/admin/orders/${o.id}`,
      }));

    const rankedLiveProducts = report.products.rows.filter(r => r.unitsSold > 0).slice(0, 5);
    if (rankedLiveProducts.length > 0) {
      topProducts = rankedLiveProducts.map(r => {
        const catProd = catalogue.products.find(p => p.id === r.productId);
        const primaryAsset = catProd?.media[0]?.key;
        return {
          id: r.productId,
          name: r.name,
          season: r.season,
          edition: r.edition,
          units: r.unitsSold,
          revenue: r.netSales,
          image: primaryAsset && primaryAsset.startsWith('/') ? primaryAsset : undefined,
        };
      });
    }
  }

  const awaitingProcessingCount = hasLiveOrders
    ? ordersState.orders.filter(o => o.status === 'open' && o.fulfillmentStatus === 'unfulfilled').length
    : overview.attention.find(a => a.id === 'processing')?.count ?? 0;
  const paymentReviewCount = hasLiveOrders
    ? ordersState.orders.filter(o => o.status === 'open' && (o.paymentStatus === 'under-review' || o.paymentStatus === 'failed')).length
    : overview.attention.find(a => a.id === 'payment')?.count ?? 0;
  const printJobsCount = hasLiveOrders
    ? ordersState.jobs.filter(j => ['pending', 'in-progress', 'quality-check', 'rework-required'].includes(j.status)).length
    : overview.attention.find(a => a.id === 'personalization')?.count ?? 0;

  const openTicketsCount = customersState.tickets.filter(t => ['open', 'in-progress', 'awaiting-customer'].includes(t.status)).length;
  const paySummary = summarizePayments(paymentsState);
  const delSummary = summarizeDelivery(deliveryState);
  const discSummary = summarizeDiscounts(discountsState);
  const mktSummary = summarizeMarketing(marketingState, ordersState.orders);
  const cmsIssues = diagnoseStorefrontIssues(storefrontState, catalogue, marketingState);
  const attention = [
    ...overview.attention.map(item => {
      if (item.id === 'processing') return { ...item, count: awaitingProcessingCount, href: '/admin/orders?tab=processing' };
      if (item.id === 'payment') return { ...item, count: Math.max(paymentReviewCount, paySummary.reviewCount), href: '/admin/payments/reconciliation' };
      if (item.id === 'personalization') return { ...item, count: printJobsCount, href: '/admin/personalization' };
      if (item.id === 'low-stock') return { ...item, count: inventory.lowStock, href: '/admin/inventory/low-stock' };
      if (item.id === 'out-of-stock') return { ...item, count: inventory.outOfStock, href: '/admin/inventory?tab=out-of-stock' };
      return item;
    }),
    ...(openTicketsCount > 0 ? [{
      id: 'support-tickets',
      title: 'Open customer support tickets',
      description: 'Customer inquiries awaiting response or resolution',
      severity: 'notice' as const,
      count: openTicketsCount,
      href: '/admin/support',
    }] : []),
    ...(delSummary.exceptions > 0 ? [{
      id: 'delivery-exceptions',
      title: 'Delivery exceptions',
      description: 'Shipments with failed or attempted delivery requiring action',
      severity: 'review' as const,
      count: delSummary.exceptions,
      href: '/admin/delivery/shipments',
    }] : []),
    ...(mktSummary.scheduledCampaigns + discSummary.scheduledCount > 0 ? [{
      id: 'marketing-scheduled',
      title: 'Scheduled promotions & campaigns',
      description: `${discSummary.activeCount} active discount(s) · ${mktSummary.activeFlashSales} active flash sale(s) · ${mktSummary.newSubscribersInPeriod} new subscriber(s)`,
      severity: 'notice' as const,
      count: mktSummary.scheduledCampaigns + discSummary.scheduledCount,
      href: '/admin/marketing',
    }] : []),
    ...cmsIssues.map(issue => ({
      id: issue.id,
      title: issue.title,
      description: issue.description,
      severity: issue.severity,
      count: 1,
      href: issue.href,
    })),
  ];

  return { ...overview, period, comparison, revenue: revenueSeries, metrics, payments, fulfillment, orders, products: topProducts, inventory, attention };
}
