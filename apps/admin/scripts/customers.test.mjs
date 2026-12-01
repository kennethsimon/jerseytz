import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { initialCatalogue } from '../lib/catalogue/model.ts';
import { DEFAULT_LOCATION_ID, initialInventory } from '../lib/inventory/model.ts';
import { initialOrdersState } from '../lib/orders/model.ts';
import { cancelOrder, createOrder } from '../lib/orders/operations.ts';
import {
  computeCustomerStats,
  evaluateSegment,
  initialCustomersState,
  renderSupportTemplate,
  sanitizeTicketForCustomer,
} from '../lib/customers/model.ts';
import {
  addCustomerNote,
  addSupportMessage,
  archiveCustomer,
  createSupportTicket,
  CustomerError,
  deleteCustomerAddress,
  deleteSegment,
  saveCustomer,
  saveCustomerAddress,
  saveSegment,
  setDefaultCustomerAddress,
  updateCustomerPreferencesAndConsent,
  updateCustomerTags,
  updateSupportTicket,
} from '../lib/customers/operations.ts';
import { localCustomersRepository } from '../lib/customers/repository.ts';

test('customer creation, TZ phone normalization, duplicate detection, addresses, tags, notes, and preferences', () => {
  let state = initialCustomersState();

  const created = saveCustomer(state, {
    firstName: 'Neema',
    lastName: 'Kilonzo',
    phone: '0712 345 678',
    email: 'Neema@Example.TZ',
    type: 'registered',
    tags: ['Football collector'],
    initialNote: 'Prefers stadium fit',
  });
  state = created.state;
  const cust = created.customer;
  assert.equal(cust.phone, '+255712345678');
  assert.equal(cust.normalizedPhone, '+255712345678');
  assert.equal(cust.normalizedEmail, 'neema@example.tz');
  assert.equal(cust.consent.marketingEmail, false); // never preselected

  // Duplicate phone triggers 409 with matching record
  assert.throws(
    () => saveCustomer(state, { firstName: 'Other', lastName: 'Person', phone: '+255 712 345 678', email: '' }),
    err => err instanceof CustomerError && err.status === 409 && err.duplicates?.length === 1,
  );

  // Saved addresses enforce single default
  state = saveCustomerAddress(state, cust.id, {
    label: 'Home', recipient: 'Neema Kilonzo', phone: '0712345678',
    region: 'Dar es Salaam', district: 'Kinondoni', ward: 'Mikocheni', street: 'Mwai Kibaki Rd',
    building: '', landmark: '', instructions: '', isDefault: true,
  });
  state = saveCustomerAddress(state, cust.id, {
    label: 'Work', recipient: 'Neema Kilonzo', phone: '0712345678',
    region: 'Dar es Salaam', district: 'Ilala', ward: 'Upanga', street: 'Ohio St',
    building: '', landmark: '', instructions: '', isDefault: false,
  });
  let current = state.customers.find(c => c.id === cust.id);
  assert.equal(current.addresses.length, 2);
  assert.equal(current.addresses.filter(a => a.isDefault).length, 1);

  const workId = current.addresses.find(a => a.label === 'Work').id;
  state = setDefaultCustomerAddress(state, cust.id, workId);
  current = state.customers.find(c => c.id === cust.id);
  assert.equal(current.addresses.find(a => a.id === workId).isDefault, true);
  assert.equal(current.addresses.filter(a => a.isDefault).length, 1);

  // Tags, notes, preferences, consent
  state = updateCustomerTags(state, [cust.id], 'add', ['Returning customer']);
  state = addCustomerNote(state, cust.id, 'VIP follow-up');
  state = updateCustomerPreferencesAndConsent(state, cust.id, { favouriteClubId: 'barcelona', preferredSize: 'M' }, { promotions: true });
  current = state.customers.find(c => c.id === cust.id);
  assert.equal(current.tags.includes('Returning customer'), true);
  assert.equal(current.notes.length, 2);
  assert.equal(current.preferences.favouriteClubId, 'barcelona');
  assert.equal(current.consent.promotions, true);

  // Deleting default address promotes remaining address
  state = deleteCustomerAddress(state, cust.id, workId);
  assert.equal(state.customers.find(c => c.id === cust.id).addresses[0].isDefault, true);

  // Archive preserves record
  state = archiveCustomer(state, cust.id);
  assert.equal(state.customers.find(c => c.id === cust.id).status, 'archived');
});

test('customer statistics exclude cancelled/unpaid orders and custom segments evaluate accurately', () => {
  const catalogue = initialCatalogue();
  const inv = initialInventory(catalogue);
  let custState = initialCustomersState();
  const c1 = saveCustomer(custState, {
    firstName: 'Juma', lastName: 'Hassan', phone: '0754 111 222', email: 'juma@example.tz',
    address: { label: 'Home', recipient: 'Juma', phone: '0754111222', region: 'Arusha', district: 'Arusha Urban', ward: '', street: 'Sokoine Rd', building: '', landmark: '', instructions: '' },
  });
  custState = c1.state;

  // Paid order of 65,000 + 5,000 delivery = 70,000
  const o1 = createOrder(initialOrdersState(), inv, catalogue, {
    source: 'whatsapp',
    customer: { firstName: 'Juma', lastName: 'Hassan', phone: '0754111222', email: 'juma@example.tz', isGuest: false, accountId: c1.customer.id },
    address: { method: 'Courier', region: 'Arusha', district: 'Arusha Urban', ward: '', street: 'Sokoine Rd', building: '', landmark: '', instructions: '', deliveryFee: 5000 },
    items: [{ id: 'i1', productId: 'argentina', variantId: 'argentina-M', locationId: DEFAULT_LOCATION_ID, quantity: 1, priceAdjustment: 0, priceAdjustmentReason: '' }],
    discountTotal: 0,
    payment: { recordNow: true, method: 'Manual dev', reference: 'REF-1' },
  });

  // Unpaid cancelled order (must NOT count toward net spending)
  const o2 = createOrder(o1.orders, o1.inventory, catalogue, {
    source: 'whatsapp',
    customer: { firstName: 'Juma', lastName: 'Hassan', phone: '0754111222', email: 'juma@example.tz', isGuest: false, accountId: c1.customer.id },
    address: { method: 'Courier', region: 'Arusha', district: 'Arusha Urban', ward: '', street: 'Sokoine Rd', building: '', landmark: '', instructions: '', deliveryFee: 0 },
    items: [{ id: 'i2', productId: 'spain', variantId: 'spain-L', locationId: DEFAULT_LOCATION_ID, quantity: 2, priceAdjustment: 0, priceAdjustmentReason: '' }],
    discountTotal: 0,
  });
  const cancelled = cancelOrder(o2.orders, o2.inventory, { orderId: o2.order.id, reason: 'customer-request' });

  const stats = computeCustomerStats(c1.customer, cancelled.orders.orders, cancelled.orders.returns);
  assert.equal(stats.totalOrders, 2);
  assert.equal(stats.totalNetSpent, 70000);
  assert.equal(stats.averageOrderValue, 70000);

  // Custom segment matching Arusha + net spend >= 50,000
  const segRes = saveSegment(custState, {
    name: 'Arusha buyers',
    description: 'Arusha customers spending >= 50k',
    match: 'all',
    conditions: [
      { field: 'region', operator: 'contains', value: 'arusha' },
      { field: 'totalSpent', operator: 'at-least', value: '50000' },
    ],
  });
  custState = segRes.state;
  const matched = evaluateSegment(segRes.segment, custState, cancelled.orders.orders, cancelled.orders.returns, catalogue);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].id, c1.customer.id);

  // Built-in default segment cannot be deleted
  assert.throws(() => deleteSegment(custState, 'seg-all'), CustomerError);
});

test('support ticket lifecycle hides internal notes from customers, supports templates, and reopens on customer reply', () => {
  let state = initialCustomersState();
  const c = saveCustomer(state, { firstName: 'Asha', lastName: 'Rashid', phone: '0713 222 333', email: 'asha@example.tz' });
  state = c.state;

  const created = createSupportTicket(state, {
    customerId: c.customer.id,
    orderId: 'ord-1',
    orderReference: 'JTZ-1001',
    subject: 'Sizing question',
    category: 'incorrect-size',
    priority: 'high',
    source: 'website',
    description: 'Can I exchange M for L?',
    fromCustomer: true,
  });
  state = created.state;
  const ticketId = created.ticket.id;

  // Staff reply + private internal note
  const replyBody = renderSupportTemplate(state.templates[0].body, { firstName: 'Asha', orderReference: 'JTZ-1001', ticketReference: created.ticket.reference });
  assert.match(replyBody, /Hello Asha/);
  assert.match(replyBody, /#JTZ-1001/);

  state = addSupportMessage(state, { ticketId, kind: 'staff-reply', body: replyBody });
  state = addSupportMessage(state, { ticketId, kind: 'internal-note', body: 'PRIVATE: Check warehouse L stock first.' });

  // Sanitized customer view strips internal notes and priority
  const sanitized = sanitizeTicketForCustomer(state.tickets.find(t => t.id === ticketId));
  assert.equal(sanitized.messages.some(m => m.kind === 'internal-note'), false);
  assert.equal('priority' in sanitized, false);
  assert.equal(sanitized.messages.length, 2);

  // Resolve then reopen via customer reply
  state = updateSupportTicket(state, { ticketId, status: 'resolved' });
  assert.equal(state.tickets.find(t => t.id === ticketId).status, 'resolved');
  state = addSupportMessage(state, { ticketId, kind: 'customer', body: 'Thanks, I still need help.' });
  assert.equal(state.tickets.find(t => t.id === ticketId).status, 'open');
});

test('local customers repository persists across refresh and enforces revision lock', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jerseytz-cust-'));
  try {
    const repo = localCustomersRepository(dir);
    const init = await repo.read();
    assert.equal(init.revision, 0);

    const saved = await repo.mutate(0, s => ({ state: saveCustomer(s, { firstName: 'Salim', lastName: 'Ali', phone: '0715 000 111', email: '' }).state }));
    assert.equal(saved.customers.revision, 1);

    await assert.rejects(
      () => repo.mutate(0, s => ({ state: s })),
      err => err instanceof CustomerError && err.status === 409,
    );

    const reloaded = await repo.read();
    assert.equal(reloaded.customers.length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
