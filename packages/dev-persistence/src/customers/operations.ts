import { randomUUID } from 'node:crypto';
import type { AdminOrder, ReturnRequest } from '../orders/model.ts';
import {
  computeCustomerStats,
  customerDisplayName,
  customerOrdersFor,
  findPotentialDuplicates,
  normalizeTzPhone,
  type CustomerConsent,
  type CustomerFootballPreferences,
  type CustomerRecord,
  type CustomerSegment,
  type CustomersState,
  type CustomerStatus,
  type CustomerType,
  type SavedAddress,
  type SegmentCondition,
  type SupportResponseTemplate,
  type SupportTicket,
  type TicketCategory,
  type TicketPriority,
  type TicketSource,
  type TicketStatus,
} from './model.ts';

export class CustomerError extends Error {
  status: number;
  duplicates?: { id: string; reference: string; name: string; phone: string; email: string }[];
  constructor(
    message: string,
    status = 400,
    duplicates?: { id: string; reference: string; name: string; phone: string; email: string }[],
  ) {
    super(message);
    this.status = status;
    this.duplicates = duplicates;
  }
}

function nextSeq(state: CustomersState, prefix: string): string {
  state.sequence += 1;
  return `${prefix}-${state.sequence}`;
}

function logActivity(customer: CustomerRecord, type: string, title: string, detail: string) {
  customer.activity.unshift({
    id: randomUUID(),
    at: new Date().toISOString(),
    type,
    title,
    detail,
  });
}

export type SaveCustomerInput = {
  id?: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  type?: CustomerType;
  status?: CustomerStatus;
  preferredLanguage?: 'en' | 'sw';
  favouriteClubId?: string;
  favouriteNationalTeamId?: string;
  preferredSize?: string;
  preferredBrandId?: string;
  tags?: string[];
  initialNote?: string;
  address?: Omit<SavedAddress, 'id' | 'isDefault'>;
  consent?: Partial<CustomerConsent>;
  allowDuplicate?: boolean;
};

export function saveCustomer(
  current: CustomersState,
  input: SaveCustomerInput,
): { state: CustomersState; customer: CustomerRecord } {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const phone = input.phone.trim();
  const email = input.email.trim();
  if (!firstName || !lastName) throw new CustomerError('Enter both first name and last name.');
  if (!phone && !email)
    throw new CustomerError('Provide a Tanzanian phone number or email address.');

  const normalizedPhone = phone ? normalizeTzPhone(phone) : '';
  if (phone && !normalizedPhone)
    throw new CustomerError('Enter a valid Tanzanian phone number (e.g. 0712 345 678).');
  const normalizedEmail = email.toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))
    throw new CustomerError('Enter a valid email address.');

  const duplicates = findPotentialDuplicates(current, phone, email, input.id);
  if (duplicates.length && !input.allowDuplicate) {
    throw new CustomerError(
      'A customer with matching contact information already exists. Review the match or confirm creating a separate record.',
      409,
      duplicates.map(d => ({
        id: d.id,
        reference: d.reference,
        name: customerDisplayName(d),
        phone: d.phone,
        email: d.email,
      })),
    );
  }

  const state = structuredClone(current);
  const now = new Date().toISOString();
  const idx = input.id ? state.customers.findIndex(c => c.id === input.id) : -1;

  if (idx >= 0) {
    const existing = state.customers[idx];
    existing.firstName = firstName;
    existing.lastName = lastName;
    existing.phone = normalizedPhone || phone;
    existing.normalizedPhone = normalizedPhone;
    existing.email = email;
    existing.normalizedEmail = normalizedEmail;
    if (input.type) existing.type = input.type;
    if (input.status) existing.status = input.status;
    if (input.preferredLanguage) existing.preferences.preferredLanguage = input.preferredLanguage;
    if (input.favouriteClubId !== undefined)
      existing.preferences.favouriteClubId = input.favouriteClubId;
    if (input.favouriteNationalTeamId !== undefined)
      existing.preferences.favouriteNationalTeamId = input.favouriteNationalTeamId;
    if (input.preferredSize !== undefined) existing.preferences.preferredSize = input.preferredSize;
    if (input.preferredBrandId !== undefined)
      existing.preferences.preferredBrandId = input.preferredBrandId;
    if (input.tags)
      existing.tags = [...new Set(input.tags.map(t => t.trim()).filter(Boolean))].slice(0, 20);
    if (input.consent) {
      existing.consent = { ...existing.consent, ...input.consent, updatedAt: now };
    }
    existing.updatedAt = now;
    logActivity(
      existing,
      'customer-updated',
      'Customer information updated',
      'Contact details or preferences saved.',
    );
    return { state, customer: existing };
  }

  const addresses: SavedAddress[] = [];
  if (input.address && (input.address.region || input.address.street)) {
    addresses.push({ ...input.address, id: randomUUID(), isDefault: true });
  }

  const customer: CustomerRecord = {
    id: randomUUID(),
    reference: nextSeq(state, 'CUS'),
    firstName,
    lastName,
    phone: normalizedPhone || phone,
    normalizedPhone,
    email,
    normalizedEmail,
    type: input.type ?? 'guest',
    status: input.status ?? 'active',
    addresses,
    preferences: {
      favouriteClubId: input.favouriteClubId ?? '',
      favouriteNationalTeamId: input.favouriteNationalTeamId ?? '',
      preferredSize: input.preferredSize ?? '',
      preferredBrandId: input.preferredBrandId ?? '',
      preferredLanguage: input.preferredLanguage ?? 'en',
    },
    consent: {
      announcements: !!input.consent?.announcements,
      promotions: !!input.consent?.promotions,
      newReleases: !!input.consent?.newReleases,
      marketingEmail: !!input.consent?.marketingEmail,
      marketingSms: !!input.consent?.marketingSms,
      updatedAt: input.consent ? now : null,
    },
    tags: [...new Set((input.tags ?? []).map(t => t.trim()).filter(Boolean))].slice(0, 20),
    notes: input.initialNote?.trim()
      ? [
          {
            id: randomUUID(),
            at: now,
            author: 'Local development',
            text: input.initialNote.trim().slice(0, 1000),
          },
        ]
      : [],
    activity: [
      {
        id: randomUUID(),
        at: now,
        type: 'customer-created',
        title: 'Customer created',
        detail: `Recorded as ${input.type ?? 'guest'} customer.`,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  state.customers.unshift(customer);
  return { state, customer };
}

export function archiveCustomer(current: CustomersState, customerId: string): CustomersState {
  const state = structuredClone(current);
  const customer = state.customers.find(c => c.id === customerId);
  if (!customer) throw new CustomerError('Customer not found.', 404);
  customer.status = 'archived';
  customer.updatedAt = new Date().toISOString();
  logActivity(
    customer,
    'customer-archived',
    'Customer archived',
    'Archived from active directory while preserving financial history.',
  );
  return state;
}

export function saveCustomerAddress(
  current: CustomersState,
  customerId: string,
  address: Omit<SavedAddress, 'id' | 'isDefault'> & { id?: string; isDefault?: boolean },
): CustomersState {
  if (!address.region.trim() || !address.street.trim())
    throw new CustomerError('Enter region and street/area.');
  const state = structuredClone(current);
  const customer = state.customers.find(c => c.id === customerId);
  if (!customer) throw new CustomerError('Customer not found.', 404);

  const idx = address.id ? customer.addresses.findIndex(a => a.id === address.id) : -1;
  const makeDefault = address.isDefault || customer.addresses.length === 0;
  const next: SavedAddress = {
    id: idx >= 0 ? customer.addresses[idx].id : randomUUID(),
    label: address.label.trim() || 'Home',
    recipient: address.recipient.trim() || customerDisplayName(customer),
    phone: normalizeTzPhone(address.phone) || address.phone.trim() || customer.phone,
    region: address.region.trim(),
    district: address.district.trim(),
    ward: address.ward.trim(),
    street: address.street.trim(),
    building: address.building.trim(),
    landmark: address.landmark.trim(),
    instructions: address.instructions.trim(),
    isDefault: makeDefault,
  };

  if (idx >= 0) customer.addresses[idx] = next;
  else customer.addresses.push(next);

  if (makeDefault) {
    for (const a of customer.addresses) a.isDefault = a.id === next.id;
  }
  customer.updatedAt = new Date().toISOString();
  return state;
}

export function deleteCustomerAddress(
  current: CustomersState,
  customerId: string,
  addressId: string,
): CustomersState {
  const state = structuredClone(current);
  const customer = state.customers.find(c => c.id === customerId);
  if (!customer) throw new CustomerError('Customer not found.', 404);
  customer.addresses = customer.addresses.filter(a => a.id !== addressId);
  if (customer.addresses.length > 0 && !customer.addresses.some(a => a.isDefault)) {
    customer.addresses[0].isDefault = true;
  }
  customer.updatedAt = new Date().toISOString();
  return state;
}

export function setDefaultCustomerAddress(
  current: CustomersState,
  customerId: string,
  addressId: string,
): CustomersState {
  const state = structuredClone(current);
  const customer = state.customers.find(c => c.id === customerId);
  if (!customer) throw new CustomerError('Customer not found.', 404);
  if (!customer.addresses.some(a => a.id === addressId))
    throw new CustomerError('Address not found.', 404);
  for (const a of customer.addresses) a.isDefault = a.id === addressId;
  customer.updatedAt = new Date().toISOString();
  return state;
}

export function addCustomerNote(
  current: CustomersState,
  customerId: string,
  text: string,
): CustomersState {
  const clean = text.trim();
  if (!clean) throw new CustomerError('Enter a note before saving.');
  const state = structuredClone(current);
  const customer = state.customers.find(c => c.id === customerId);
  if (!customer) throw new CustomerError('Customer not found.', 404);
  const now = new Date().toISOString();
  customer.notes.unshift({
    id: randomUUID(),
    at: now,
    author: 'Local development',
    text: clean.slice(0, 1000),
  });
  customer.updatedAt = now;
  return state;
}

export function updateCustomerTags(
  current: CustomersState,
  customerIds: string[],
  mode: 'set' | 'add' | 'remove',
  tags: string[],
): CustomersState {
  const clean = [...new Set(tags.map(t => t.trim()).filter(Boolean))];
  const state = structuredClone(current);
  const now = new Date().toISOString();
  for (const id of customerIds) {
    const customer = state.customers.find(c => c.id === id);
    if (!customer) continue;
    if (mode === 'set') customer.tags = clean;
    else if (mode === 'add') customer.tags = [...new Set([...customer.tags, ...clean])];
    else customer.tags = customer.tags.filter(t => !clean.includes(t));
    customer.updatedAt = now;
  }
  return state;
}

export function updateCustomerPreferencesAndConsent(
  current: CustomersState,
  customerId: string,
  preferences?: Partial<CustomerFootballPreferences>,
  consent?: Partial<CustomerConsent>,
): CustomersState {
  const state = structuredClone(current);
  const customer = state.customers.find(c => c.id === customerId);
  if (!customer) throw new CustomerError('Customer not found.', 404);
  const now = new Date().toISOString();
  if (preferences) customer.preferences = { ...customer.preferences, ...preferences };
  if (consent) customer.consent = { ...customer.consent, ...consent, updatedAt: now };
  customer.updatedAt = now;
  logActivity(
    customer,
    'preferences-updated',
    'Preferences updated',
    'Customer football or communication preferences saved.',
  );
  return state;
}

export function saveSegment(
  current: CustomersState,
  input: {
    id?: string;
    name: string;
    description: string;
    match: 'all' | 'any';
    conditions: SegmentCondition[];
  },
): { state: CustomersState; segment: CustomerSegment } {
  const name = input.name.trim();
  if (!name) throw new CustomerError('Enter a segment name.');
  const state = structuredClone(current);
  const now = new Date().toISOString();
  const idx = input.id ? state.segments.findIndex(s => s.id === input.id) : -1;
  if (idx >= 0 && state.segments[idx].kind === 'default') {
    throw new CustomerError(
      'Built-in default segments cannot be overwritten. Duplicate it to create a custom segment.',
    );
  }
  const segment: CustomerSegment = {
    id: idx >= 0 ? state.segments[idx].id : randomUUID(),
    name,
    description: input.description.trim().slice(0, 300),
    kind: 'custom',
    match: input.match,
    conditions: input.conditions,
    updatedAt: now,
  };
  if (idx >= 0) state.segments[idx] = segment;
  else state.segments.push(segment);
  return { state, segment };
}

export function deleteSegment(current: CustomersState, segmentId: string): CustomersState {
  const state = structuredClone(current);
  const seg = state.segments.find(s => s.id === segmentId);
  if (!seg) throw new CustomerError('Segment not found.', 404);
  if (seg.kind === 'default')
    throw new CustomerError('Built-in default segments cannot be deleted.');
  state.segments = state.segments.filter(s => s.id !== segmentId);
  return state;
}

export function createSupportTicket(
  current: CustomersState,
  input: {
    customerId: string;
    orderId?: string;
    orderReference?: string;
    subject: string;
    category: TicketCategory;
    priority?: TicketPriority;
    source: TicketSource;
    description: string;
    fromCustomer?: boolean;
  },
): { state: CustomersState; ticket: SupportTicket } {
  const subject = input.subject.trim();
  const description = input.description.trim();
  if (!subject || !description) throw new CustomerError('Enter a subject and description.');

  const state = structuredClone(current);
  const customer = state.customers.find(c => c.id === input.customerId);
  if (!customer) throw new CustomerError('Select a valid customer.', 404);

  const now = new Date().toISOString();
  const ticket: SupportTicket = {
    id: randomUUID(),
    reference: nextSeq(state, 'SUP'),
    customerId: customer.id,
    customerName: customerDisplayName(customer),
    customerPhone: customer.phone,
    customerEmail: customer.email,
    orderId: input.orderId ?? '',
    orderReference: input.orderReference ?? '',
    subject: subject.slice(0, 160),
    category: input.category,
    priority: input.priority ?? 'normal',
    status: 'open',
    source: input.source,
    assignedTo: '',
    messages: [
      {
        id: randomUUID(),
        at: now,
        kind: input.fromCustomer ? 'customer' : 'staff-reply',
        author: input.fromCustomer ? customerDisplayName(customer) : 'Local development',
        body: description.slice(0, 2000),
      },
    ],
    createdAt: now,
    updatedAt: now,
    resolvedAt: null,
  };

  state.tickets.unshift(ticket);
  logActivity(customer, 'support-opened', `Support ticket ${ticket.reference} opened`, subject);
  return { state, ticket };
}

export function addSupportMessage(
  current: CustomersState,
  input: {
    ticketId: string;
    kind: 'customer' | 'staff-reply' | 'internal-note';
    body: string;
    author?: string;
  },
): CustomersState {
  const body = input.body.trim();
  if (!body) throw new CustomerError('Enter a message before sending.');
  const state = structuredClone(current);
  const ticket = state.tickets.find(t => t.id === input.ticketId);
  if (!ticket) throw new CustomerError('Support ticket not found.', 404);

  const now = new Date().toISOString();
  ticket.messages.push({
    id: randomUUID(),
    at: now,
    kind: input.kind,
    author: input.author ?? (input.kind === 'customer' ? ticket.customerName : 'Local development'),
    body: body.slice(0, 2000),
  });

  if (
    input.kind === 'customer' &&
    (ticket.status === 'resolved' || ticket.status === 'awaiting-customer')
  ) {
    ticket.status = 'open';
    ticket.resolvedAt = null;
  } else if (input.kind === 'staff-reply' && ticket.status === 'open') {
    ticket.status = 'awaiting-customer';
  }
  ticket.updatedAt = now;
  return state;
}

const allowedTicketTransitions: Record<TicketStatus, readonly TicketStatus[]> = {
  open: ['in-progress', 'awaiting-customer', 'resolved', 'closed'],
  'in-progress': ['awaiting-customer', 'resolved', 'open', 'closed'],
  'awaiting-customer': ['in-progress', 'resolved', 'open', 'closed'],
  resolved: ['open', 'closed'],
  closed: ['open'],
};

export function updateSupportTicket(
  current: CustomersState,
  input: {
    ticketId: string;
    status?: TicketStatus;
    priority?: TicketPriority;
    assignedTo?: string;
  },
): CustomersState {
  const state = structuredClone(current);
  const ticket = state.tickets.find(t => t.id === input.ticketId);
  if (!ticket) throw new CustomerError('Support ticket not found.', 404);

  const now = new Date().toISOString();
  if (input.status && input.status !== ticket.status) {
    if (!allowedTicketTransitions[ticket.status].includes(input.status)) {
      throw new CustomerError(`Cannot transition ticket from ${ticket.status} to ${input.status}.`);
    }
    ticket.status = input.status;
    ticket.resolvedAt =
      input.status === 'resolved' ? now : input.status === 'open' ? null : ticket.resolvedAt;
    ticket.messages.push({
      id: randomUUID(),
      at: now,
      kind: 'system',
      author: 'Local development',
      body: `Status changed to ${input.status}.`,
    });
    const customer = state.customers.find(c => c.id === ticket.customerId);
    if (customer && input.status === 'resolved') {
      logActivity(
        customer,
        'support-resolved',
        `Support ticket ${ticket.reference} resolved`,
        ticket.subject,
      );
    }
  }
  if (input.priority) ticket.priority = input.priority;
  if (input.assignedTo !== undefined) ticket.assignedTo = input.assignedTo.trim().slice(0, 100);
  ticket.updatedAt = now;
  return state;
}

export function saveSupportTemplate(
  current: CustomersState,
  input: { id?: string; name: string; category: TicketCategory; body: string },
): CustomersState {
  if (!input.name.trim() || !input.body.trim())
    throw new CustomerError('Template name and body are required.');
  const state = structuredClone(current);
  const idx = input.id ? state.templates.findIndex(t => t.id === input.id) : -1;
  const tpl: SupportResponseTemplate = {
    id: idx >= 0 ? state.templates[idx].id : randomUUID(),
    name: input.name.trim().slice(0, 100),
    category: input.category,
    body: input.body.trim().slice(0, 2000),
  };
  if (idx >= 0) state.templates[idx] = tpl;
  else state.templates.push(tpl);
  return state;
}

export function deleteSupportTemplate(current: CustomersState, templateId: string): CustomersState {
  const state = structuredClone(current);
  state.templates = state.templates.filter(t => t.id !== templateId);
  return state;
}

export function exportCustomersCsv(
  customers: readonly CustomerRecord[],
  orders: readonly AdminOrder[],
  returns: readonly ReturnRequest[],
): string {
  const esc = (v: string | number) =>
    /[",\r\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v);
  const headers = [
    'Reference',
    'Name',
    'Phone',
    'Email',
    'Type',
    'Status',
    'Region',
    'Orders',
    'Net Spent (TZS)',
    'Last Order',
    'Tags',
  ];
  const rows = customers.map(c => {
    const stats = computeCustomerStats(c, orders, returns);
    const region =
      c.addresses.find(a => a.isDefault)?.region ??
      customerOrdersFor(c, orders)[0]?.address.region ??
      '';
    return [
      c.reference,
      customerDisplayName(c),
      c.phone,
      c.email,
      c.type,
      c.status,
      region,
      stats.totalOrders,
      stats.totalNetSpent,
      stats.lastOrderDate ?? '',
      c.tags.join('; '),
    ];
  });
  return [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\r\n');
}
