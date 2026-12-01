import type { Catalogue } from '../catalogue/model.ts';
import type { AdminOrder, ReturnRequest } from '../orders/model.ts';

export const customerStatuses = [
  ['active', 'Active'],
  ['inactive', 'Inactive'],
  ['archived', 'Archived'],
] as const;
export type CustomerStatus = (typeof customerStatuses)[number][0];

export const customerTypes = [
  ['registered', 'Registered'],
  ['guest', 'Guest'],
] as const;
export type CustomerType = (typeof customerTypes)[number][0];

export type SavedAddress = {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  region: string;
  district: string;
  ward: string;
  street: string;
  building: string;
  landmark: string;
  instructions: string;
  isDefault: boolean;
};

export type CustomerFootballPreferences = {
  favouriteClubId: string;
  favouriteNationalTeamId: string;
  preferredSize: string;
  preferredBrandId: string;
  preferredLanguage: 'en' | 'sw';
};

export type CustomerConsent = {
  announcements: boolean;
  promotions: boolean;
  newReleases: boolean;
  marketingEmail: boolean;
  marketingSms: boolean;
  updatedAt: string | null;
};

export type CustomerNote = {
  id: string;
  at: string;
  author: string;
  text: string;
};

export type CustomerActivityEvent = {
  id: string;
  at: string;
  type: string;
  title: string;
  detail: string;
};

export type CustomerRecord = {
  id: string;
  reference: string;
  firstName: string;
  lastName: string;
  phone: string;
  normalizedPhone: string;
  email: string;
  normalizedEmail: string;
  type: CustomerType;
  status: CustomerStatus;
  addresses: SavedAddress[];
  preferences: CustomerFootballPreferences;
  consent: CustomerConsent;
  tags: string[];
  notes: CustomerNote[];
  activity: CustomerActivityEvent[];
  createdAt: string;
  updatedAt: string;
};

export const segmentConditionFields = [
  ['orderCount', 'Order count'],
  ['totalSpent', 'Total net spending (TZS)'],
  ['lastOrderDays', 'Days since last order'],
  ['registeredDays', 'Days since registration'],
  ['region', 'Delivery region'],
  ['tag', 'Customer tag'],
  ['marketingConsent', 'Marketing consent'],
  ['purchasedProduct', 'Purchased product'],
  ['purchasedTeam', 'Purchased team'],
  ['status', 'Account status'],
  ['openTickets', 'Open support tickets'],
] as const;
export type SegmentConditionField = (typeof segmentConditionFields)[number][0];
export type SegmentOperator = 'is' | 'at-least' | 'at-most' | 'contains';

export type SegmentCondition = {
  field: SegmentConditionField;
  operator: SegmentOperator;
  value: string;
};

export type CustomerSegment = {
  id: string;
  name: string;
  description: string;
  kind: 'default' | 'custom';
  match: 'all' | 'any';
  conditions: SegmentCondition[];
  updatedAt: string;
};

export const ticketStatuses = [
  ['open', 'Open'],
  ['in-progress', 'In progress'],
  ['awaiting-customer', 'Awaiting customer'],
  ['resolved', 'Resolved'],
  ['closed', 'Closed'],
] as const;
export type TicketStatus = (typeof ticketStatuses)[number][0];

export const ticketPriorities = [
  ['low', 'Low'],
  ['normal', 'Normal'],
  ['high', 'High'],
  ['urgent', 'Urgent'],
] as const;
export type TicketPriority = (typeof ticketPriorities)[number][0];

export const ticketCategories = [
  ['order-inquiry', 'Order inquiry'],
  ['payment-issue', 'Payment issue'],
  ['delivery-issue', 'Delivery issue'],
  ['incorrect-jersey', 'Incorrect jersey'],
  ['incorrect-size', 'Incorrect size'],
  ['personalization-issue', 'Personalization issue'],
  ['damaged-product', 'Damaged product'],
  ['return-request', 'Return request'],
  ['account-issue', 'Account issue'],
  ['general-inquiry', 'General inquiry'],
] as const;
export type TicketCategory = (typeof ticketCategories)[number][0];

export const ticketSources = [
  ['website', 'Website'],
  ['whatsapp', 'WhatsApp'],
  ['phone', 'Phone'],
  ['email', 'Email'],
  ['instagram', 'Instagram'],
  ['walk-in', 'Walk-in'],
  ['other', 'Other'],
] as const;
export type TicketSource = (typeof ticketSources)[number][0];

export type SupportMessage = {
  id: string;
  at: string;
  kind: 'customer' | 'staff-reply' | 'internal-note' | 'system';
  author: string;
  body: string;
};

export type SupportTicket = {
  id: string;
  reference: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  orderId: string;
  orderReference: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  source: TicketSource;
  assignedTo: string;
  messages: SupportMessage[];
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
};

export type SupportResponseTemplate = {
  id: string;
  name: string;
  category: TicketCategory;
  body: string;
};

export type CustomersState = {
  revision: number;
  sequence: number;
  customers: CustomerRecord[];
  segments: CustomerSegment[];
  tickets: SupportTicket[];
  templates: SupportResponseTemplate[];
};

export const HIGH_VALUE_THRESHOLD_TZS = 200_000;
export const INACTIVE_DAYS_THRESHOLD = 90;
export const RECENT_ACTIVE_DAYS = 30;

export function normalizeTzPhone(input: string): string {
  const value = input.trim();
  if (!value) return '';
  const compact = value.replace(/[\s().-]/g, '');
  const local = compact.replace(/^(?:\+255|000255|00255|255|0)(?=\d{9}$)/, '');
  return /^(?:[67]\d{8}|2[2-8]\d{7})$/.test(local) ? `+255${local}` : '';
}

export function defaultSegments(): CustomerSegment[] {
  const now = '2026-01-01T00:00:00.000Z';
  return [
    {
      id: 'seg-all',
      name: 'All customers',
      description: 'Every non-archived customer record.',
      kind: 'default',
      match: 'all',
      conditions: [{ field: 'status', operator: 'is', value: 'active' }],
      updatedAt: now,
    },
    {
      id: 'seg-first-time',
      name: 'First-time buyers',
      description: 'Customers with exactly 1 completed or paid order.',
      kind: 'default',
      match: 'all',
      conditions: [{ field: 'orderCount', operator: 'is', value: '1' }],
      updatedAt: now,
    },
    {
      id: 'seg-returning',
      name: 'Returning customers',
      description: 'Customers with 2 or more orders.',
      kind: 'default',
      match: 'all',
      conditions: [{ field: 'orderCount', operator: 'at-least', value: '2' }],
      updatedAt: now,
    },
    {
      id: 'seg-high-value',
      name: 'High-value customers',
      description: `Net spending of at least TZS ${HIGH_VALUE_THRESHOLD_TZS.toLocaleString('en-TZ')}.`,
      kind: 'default',
      match: 'all',
      conditions: [
        { field: 'totalSpent', operator: 'at-least', value: String(HIGH_VALUE_THRESHOLD_TZS) },
      ],
      updatedAt: now,
    },
    {
      id: 'seg-recent',
      name: 'Recently active',
      description: `Ordered within the last ${RECENT_ACTIVE_DAYS} days.`,
      kind: 'default',
      match: 'all',
      conditions: [
        { field: 'lastOrderDays', operator: 'at-most', value: String(RECENT_ACTIVE_DAYS) },
      ],
      updatedAt: now,
    },
    {
      id: 'seg-inactive',
      name: 'Inactive customers',
      description: `No order in the last ${INACTIVE_DAYS_THRESHOLD} days.`,
      kind: 'default',
      match: 'all',
      conditions: [
        { field: 'lastOrderDays', operator: 'at-least', value: String(INACTIVE_DAYS_THRESHOLD) },
      ],
      updatedAt: now,
    },
    {
      id: 'seg-open-support',
      name: 'Open support tickets',
      description: 'Customers with at least one open or in-progress support ticket.',
      kind: 'default',
      match: 'all',
      conditions: [{ field: 'openTickets', operator: 'at-least', value: '1' }],
      updatedAt: now,
    },
  ];
}

export function defaultTemplates(): SupportResponseTemplate[] {
  return [
    {
      id: 'tpl-order-status',
      name: 'Order status update',
      category: 'order-inquiry',
      body: 'Hello {{firstName}}, thank you for contacting JerseyTZ regarding order {{orderReference}}. We are checking the latest preparation status and will update you shortly.',
    },
    {
      id: 'tpl-delivery',
      name: 'Delivery update',
      category: 'delivery-issue',
      body: 'Hello {{firstName}}, we are following up on the delivery status for order {{orderReference}}. Please confirm your delivery area and contact number so our team can assist.',
    },
    {
      id: 'tpl-size',
      name: 'Size exchange inquiry',
      category: 'incorrect-size',
      body: 'Hello {{firstName}}, we received your sizing inquiry for order {{orderReference}}. Please let us know the size you need and whether the jersey is unworn with tags attached so our team can review eligibility.',
    },
    {
      id: 'tpl-print',
      name: 'Personalization inquiry',
      category: 'personalization-issue',
      body: 'Hello {{firstName}}, thank you for reaching out about personalization on order {{orderReference}}. Please share the requested name and number details so we can review your printing job.',
    },
    {
      id: 'tpl-payment',
      name: 'Payment under review',
      category: 'payment-issue',
      body: 'Hello {{firstName}}, we have received your payment inquiry for order {{orderReference}} (ticket {{ticketReference}}). Please share your transaction reference so our team can verify it.',
    },
    {
      id: 'tpl-return',
      name: 'Return request received',
      category: 'return-request',
      body: 'Hello {{firstName}}, we have logged your return inquiry for order {{orderReference}}. Our team will review the item details and follow up with next steps.',
    },
  ];
}

export function initialCustomersState(): CustomersState {
  return {
    revision: 0,
    sequence: 1000,
    customers: [],
    segments: defaultSegments(),
    tickets: [],
    templates: defaultTemplates(),
  };
}

export function customerDisplayName(c: Pick<CustomerRecord, 'firstName' | 'lastName'>): string {
  return `${c.firstName} ${c.lastName}`.trim() || 'Unnamed customer';
}

export function customerOrdersFor(
  customer: CustomerRecord,
  orders: readonly AdminOrder[],
): AdminOrder[] {
  return orders.filter(o => {
    if (o.customer.accountId && o.customer.accountId === customer.id) return true;
    const orderPhone = normalizeTzPhone(o.customer.phone);
    if (customer.normalizedPhone && orderPhone && orderPhone === customer.normalizedPhone)
      return true;
    const orderEmail = o.customer.email.trim().toLowerCase();
    if (customer.normalizedEmail && orderEmail && orderEmail === customer.normalizedEmail)
      return true;
    return false;
  });
}

export type CustomerStats = {
  totalOrders: number;
  completedOrders: number;
  totalNetSpent: number;
  averageOrderValue: number;
  lastOrderDate: string | null;
  returnedOrders: number;
};

export function computeCustomerStats(
  customer: CustomerRecord,
  orders: readonly AdminOrder[],
  returns: readonly ReturnRequest[],
): CustomerStats {
  const mine = customerOrdersFor(customer, orders);
  const completedOrders = mine.filter(
    o => o.status === 'completed' || o.fulfillmentStatus === 'delivered',
  ).length;
  // Financial rule: only count paid, non-cancelled orders net of refunds
  const paidOrders = mine.filter(o => o.paymentStatus === 'paid' && o.status !== 'cancelled');
  const totalNetSpent = paidOrders.reduce(
    (s, o) => s + Math.max(0, o.amountPaid - o.amountRefunded),
    0,
  );
  const averageOrderValue = paidOrders.length ? Math.round(totalNetSpent / paidOrders.length) : 0;
  const sortedDates = mine
    .map(o => o.createdAt)
    .sort()
    .reverse();
  const orderIds = new Set(mine.map(o => o.id));
  const returnedOrders = new Set(
    returns
      .filter(r => orderIds.has(r.orderId) && r.status !== 'cancelled' && r.status !== 'rejected')
      .map(r => r.orderId),
  ).size;

  return {
    totalOrders: mine.length,
    completedOrders,
    totalNetSpent,
    averageOrderValue,
    lastOrderDate: sortedDates[0] ?? null,
    returnedOrders,
  };
}

export function findPotentialDuplicates(
  state: CustomersState,
  phone: string,
  email: string,
  excludeId?: string,
): CustomerRecord[] {
  const normPhone = normalizeTzPhone(phone);
  const normEmail = email.trim().toLowerCase();
  if (!normPhone && !normEmail) return [];
  return state.customers.filter(c => {
    if (c.id === excludeId) return false;
    if (normPhone && c.normalizedPhone && c.normalizedPhone === normPhone) return true;
    if (normEmail && c.normalizedEmail && c.normalizedEmail === normEmail) return true;
    return false;
  });
}

export function evaluateSegment(
  segment: CustomerSegment,
  state: CustomersState,
  orders: readonly AdminOrder[],
  returns: readonly ReturnRequest[],
  catalogue?: Catalogue,
  nowMs = Date.now(),
): CustomerRecord[] {
  return state.customers.filter(customer => {
    if (
      customer.status === 'archived' &&
      !segment.conditions.some(c => c.field === 'status' && c.value === 'archived')
    ) {
      return false;
    }
    const stats = computeCustomerStats(customer, orders, returns);
    const mine = customerOrdersFor(customer, orders);
    const openTicketCount = state.tickets.filter(
      t =>
        t.customerId === customer.id &&
        ['open', 'in-progress', 'awaiting-customer'].includes(t.status),
    ).length;
    const daysSinceLast = stats.lastOrderDate
      ? Math.floor((nowMs - Date.parse(stats.lastOrderDate)) / 86_400_000)
      : 9999;
    const daysSinceReg = Math.floor((nowMs - Date.parse(customer.createdAt)) / 86_400_000);
    const hasMarketing =
      customer.consent.announcements ||
      customer.consent.promotions ||
      customer.consent.newReleases ||
      customer.consent.marketingEmail ||
      customer.consent.marketingSms;
    const regions = [
      ...customer.addresses.map(a => a.region.toLowerCase()),
      ...mine.map(o => o.address.region.toLowerCase()),
    ];

    const check = (cond: SegmentCondition): boolean => {
      const val = cond.value.trim().toLowerCase();
      const num = Number(cond.value);
      const cmp = (actual: number) =>
        cond.operator === 'at-least'
          ? actual >= num
          : cond.operator === 'at-most'
            ? actual <= num
            : actual === num;

      switch (cond.field) {
        case 'orderCount':
          return cmp(stats.totalOrders);
        case 'totalSpent':
          return cmp(stats.totalNetSpent);
        case 'lastOrderDays':
          return cmp(daysSinceLast);
        case 'registeredDays':
          return cmp(daysSinceReg);
        case 'openTickets':
          return cmp(openTicketCount);
        case 'region':
          return regions.some(r => r.includes(val));
        case 'tag':
          return customer.tags.some(t => t.toLowerCase() === val);
        case 'marketingConsent':
          return val === 'yes' || val === 'true' ? hasMarketing : !hasMarketing;
        case 'status':
          return customer.status === val;
        case 'purchasedProduct':
          return mine.some(o =>
            o.items.some(
              i =>
                i.snapshot.productId === cond.value ||
                i.snapshot.productName.toLowerCase().includes(val),
            ),
          );
        case 'purchasedTeam': {
          const teamName =
            catalogue?.teams.find(t => t.id === cond.value)?.name.toLowerCase() ?? val;
          return mine.some(o => o.items.some(i => i.snapshot.teamName.toLowerCase() === teamName));
        }
        default:
          return false;
      }
    };

    if (!segment.conditions.length) return true;
    return segment.match === 'all'
      ? segment.conditions.every(check)
      : segment.conditions.some(check);
  });
}

export function sanitizeTicketForCustomer(ticket: SupportTicket) {
  return {
    id: ticket.id,
    reference: ticket.reference,
    orderReference: ticket.orderReference,
    subject: ticket.subject,
    category: ticket.category,
    status: ticket.status,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    resolvedAt: ticket.resolvedAt,
    messages: ticket.messages.filter(m => m.kind !== 'internal-note'),
  };
}

export function renderSupportTemplate(
  template: string,
  vars: { firstName?: string; orderReference?: string; ticketReference?: string },
): string {
  return template
    .replaceAll('{{firstName}}', vars.firstName || 'there')
    .replaceAll(
      '{{orderReference}}',
      vars.orderReference ? `#${vars.orderReference}` : 'your order',
    )
    .replaceAll('{{ticketReference}}', vars.ticketReference || '');
}
