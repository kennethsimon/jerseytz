import type { Catalogue } from '../catalogue/model.ts';
import type { CustomersState } from '../customers/model.ts';
import { summarizeDelivery, type DeliveryState } from '../delivery/model.ts';
import { summarizeInventory, type InventoryState } from '../inventory/model.ts';
import { summarizeMarketing, type MarketingState } from '../marketing/model.ts';
import type { OrdersState } from '../orders/model.ts';
import { summarizePayments, type PaymentsState } from '../payments/model.ts';
import { diagnoseStorefrontIssues, type StorefrontCmsState } from '../storefront/model.ts';
import { effectiveInvitationStatus, type StaffMember, type SystemSettingsState } from './model.ts';

export type AdminNotificationItem = {
  id: string;
  eventKey: string;
  category: 'orders' | 'payments' | 'inventory' | 'support' | 'operations' | 'staff' | 'cms';
  title: string;
  description: string;
  href: string;
  createdAt: string;
  read: boolean;
  severity: 'info' | 'warning' | 'critical';
};

/**
 * Generates real operational in-app notifications from verified workspace records.
 * Never fabricates alert counts.
 */
export function buildOperationalNotifications(params: {
  catalogue: Catalogue;
  inventory: InventoryState;
  orders: OrdersState;
  customers: CustomersState;
  payments: PaymentsState;
  delivery: DeliveryState;
  marketing: MarketingState;
  storefront: StorefrontCmsState;
  settings: SystemSettingsState;
  activeStaff?: StaffMember | null;
  nowIso?: string;
}): AdminNotificationItem[] {
  const {
    catalogue,
    inventory,
    orders,
    customers,
    payments,
    delivery,
    marketing,
    storefront,
    settings,
    activeStaff,
  } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();

  const prefMap = new Map(settings.notificationPreferences.map(p => [p.eventKey, p]));
  const mutedSet = new Set(activeStaff?.mutedNotificationEvents ?? []);
  const readSet = new Set(settings.readNotificationIds);

  const isEnabled = (eventKey: string) => {
    if (mutedSet.has(eventKey)) return false;
    const pref = prefMap.get(eventKey);
    return pref ? pref.inApp : true;
  };

  const list: AdminNotificationItem[] = [];
  const push = (item: Omit<AdminNotificationItem, 'read'>) => {
    if (!isEnabled(item.eventKey)) return;
    list.push({ ...item, read: readSet.has(item.id) });
  };

  // 1. Unfulfilled open orders
  for (const ord of orders.orders
    .filter(o => o.status === 'open' && o.fulfillmentStatus === 'unfulfilled')
    .slice(0, 5)) {
    push({
      id: `notif-order-${ord.id}`,
      eventKey: 'order.created',
      category: 'orders',
      title: `Order ${ord.reference} awaiting fulfillment`,
      description: `${ord.customer.firstName} ${ord.customer.lastName} · TZS ${ord.total.toLocaleString('en-TZ')} (${ord.paymentStatus})`,
      href: `/admin/orders/${ord.id}`,
      createdAt: ord.createdAt,
      severity: 'info',
    });
  }

  // 2. Payment failed or reconciliation review
  const paySum = summarizePayments(payments);
  if (paySum.reviewCount > 0) {
    push({
      id: `notif-pay-review-${paySum.reviewCount}`,
      eventKey: 'payment.failed_or_review',
      category: 'payments',
      title: `${paySum.reviewCount} payment(s) require reconciliation review`,
      description: 'Inspect unverified or mismatched mobile-money / card transactions.',
      href: '/admin/payments/reconciliation',
      createdAt: payments.transactions[0]?.updatedAt ?? nowIso,
      severity: 'warning',
    });
  }

  // 3. Pending refund approvals
  const pendingRefunds = payments.refunds.filter(
    r => r.status === 'requested' || r.status === 'under-review',
  );
  if (pendingRefunds.length > 0) {
    push({
      id: `notif-refund-pending-${pendingRefunds.length}`,
      eventKey: 'refund.pending_approval',
      category: 'payments',
      title: `${pendingRefunds.length} refund request(s) awaiting approval`,
      description: 'Review requested customer refunds before processing payouts.',
      href: '/admin/payments/refunds',
      createdAt: pendingRefunds[0].createdAt,
      severity: 'warning',
    });
  }

  // 4. Verified low-stock or out-of-stock variants
  const invSum = summarizeInventory(catalogue, inventory);
  if (invSum.hasVerifiedStock && (invSum.outOfStockCount > 0 || invSum.lowStockCount > 0)) {
    push({
      id: `notif-inv-${invSum.outOfStockCount}-${invSum.lowStockCount}`,
      eventKey: 'inventory.low_or_out',
      category: 'inventory',
      title: `${invSum.outOfStockCount} out-of-stock · ${invSum.lowStockCount} low-stock variant(s)`,
      description: 'Replenish verified jersey sizes below threshold.',
      href: '/admin/inventory/low-stock',
      createdAt: nowIso,
      severity: invSum.outOfStockCount > 0 ? 'critical' : 'warning',
    });
  }

  // 5. Open customer support tickets
  const openTickets = customers.tickets.filter(t =>
    ['open', 'in-progress', 'awaiting-customer'].includes(t.status),
  );
  if (openTickets.length > 0) {
    push({
      id: `notif-support-${openTickets.length}`,
      eventKey: 'support.ticket_open',
      category: 'support',
      title: `${openTickets.length} open customer support inquiry(ies)`,
      description: `Latest: ${openTickets[0].subject}`,
      href: `/admin/support/${openTickets[0].id}`,
      createdAt: openTickets[0].updatedAt,
      severity: 'info',
    });
  }

  // 6. Personalization rework or delayed jobs
  const reworkJobs = orders.jobs.filter(
    j => j.status === 'rework-required' || j.status === 'quality-check',
  );
  if (reworkJobs.length > 0) {
    push({
      id: `notif-print-${reworkJobs.length}`,
      eventKey: 'personalization.queue_alert',
      category: 'operations',
      title: `${reworkJobs.length} jersey print job(s) in QC or rework`,
      description: 'Complete quality verification so orders can proceed to packing.',
      href: '/admin/personalization',
      createdAt: reworkJobs[0].createdAt,
      severity: 'warning',
    });
  }

  // 7. Shipment exceptions
  const delSum = summarizeDelivery(delivery);
  if (delSum.exceptions > 0) {
    push({
      id: `notif-deliv-exc-${delSum.exceptions}`,
      eventKey: 'delivery.exception',
      category: 'operations',
      title: `${delSum.exceptions} shipment delivery exception(s)`,
      description: 'Resolve failed or attempted courier deliveries.',
      href: '/admin/delivery/shipments',
      createdAt: nowIso,
      severity: 'critical',
    });
  }

  // 8. Pending staff invitations
  const pendingInvites = settings.invitations.filter(
    i => effectiveInvitationStatus(i, nowIso) === 'pending',
  );
  if (pendingInvites.length > 0) {
    push({
      id: `notif-invites-${pendingInvites.length}`,
      eventKey: 'staff.invitation_pending',
      category: 'staff',
      title: `${pendingInvites.length} pending staff invitation(s)`,
      description: `Latest recipient: ${pendingInvites[0].email}`,
      href: '/admin/settings/staff/invitations',
      createdAt: pendingInvites[0].createdAt,
      severity: 'info',
    });
  }

  // 9. Storefront CMS or scheduled campaign alerts
  const cmsIssues = diagnoseStorefrontIssues(storefront, catalogue, marketing);
  const mktSum = summarizeMarketing(marketing, orders.orders);
  if (cmsIssues.length > 0) {
    push({
      id: `notif-cms-${cmsIssues[0].id}`,
      eventKey: 'cms.issue_detected',
      category: 'cms',
      title: cmsIssues[0].title,
      description: cmsIssues[0].description,
      href: cmsIssues[0].href,
      createdAt: nowIso,
      severity: 'warning',
    });
  } else if (mktSum.scheduledCampaigns > 0) {
    push({
      id: `notif-camp-sched-${mktSum.scheduledCampaigns}`,
      eventKey: 'cms.issue_detected',
      category: 'cms',
      title: `${mktSum.scheduledCampaigns} scheduled marketing campaign(s)`,
      description: 'Review upcoming matchday banners and linked discount codes.',
      href: '/admin/marketing/campaigns',
      createdAt: nowIso,
      severity: 'info',
    });
  }

  return list;
}
