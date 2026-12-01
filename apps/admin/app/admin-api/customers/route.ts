import { boundedBody } from '../../../lib/catalogue/request';
import {
  addCustomerNote,
  addSupportMessage,
  archiveCustomer,
  createSupportTicket,
  CustomerError,
  deleteCustomerAddress,
  deleteSegment,
  deleteSupportTemplate,
  saveCustomer,
  saveCustomerAddress,
  saveSegment,
  saveSupportTemplate,
  setDefaultCustomerAddress,
  updateCustomerPreferencesAndConsent,
  updateCustomerTags,
  updateSupportTicket,
} from '../../../lib/customers/operations';
import { adminCustomersRepository } from '../../../lib/customers/server';

export async function GET() {
  const { customers: custRepo, orders: ordRepo } = adminCustomersRepository('customers:read');
  const [customers, orders] = await Promise.all([custRepo.read(), ordRepo.read()]);
  return Response.json({ customers, orders });
}

export async function POST(request: Request) {
  const { customers: custRepo } = adminCustomersRepository('customers:write');
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'This write must originate from the admin app.' }, { status: 403 });
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return Response.json({ error: 'Expected JSON payload.' }, { status: 415 });
  }

  try {
    const raw = await boundedBody(request, 4 * 1024 * 1024);
    let body;
    try { body = JSON.parse(new TextDecoder().decode(raw)); }
    catch { throw new CustomerError('Invalid JSON payload.'); }
    if (!body || typeof body.revision !== 'number' || typeof body.action !== 'string') {
      throw new CustomerError('Missing revision or action.');
    }

    const result = await custRepo.mutate(body.revision, current => {
      switch (body.action) {
        case 'customer-save': {
          const res = saveCustomer(current, body.payload);
          return { state: res.state, meta: { customerId: res.customer.id } };
        }
        case 'customer-archive':
          return { state: archiveCustomer(current, body.payload.customerId) };
        case 'address-save':
          return { state: saveCustomerAddress(current, body.payload.customerId, body.payload.address) };
        case 'address-delete':
          return { state: deleteCustomerAddress(current, body.payload.customerId, body.payload.addressId) };
        case 'address-default':
          return { state: setDefaultCustomerAddress(current, body.payload.customerId, body.payload.addressId) };
        case 'customer-note':
          return { state: addCustomerNote(current, body.payload.customerId, body.payload.text) };
        case 'customer-tags':
          return { state: updateCustomerTags(current, body.payload.customerIds, body.payload.mode, body.payload.tags) };
        case 'customer-prefs':
          return { state: updateCustomerPreferencesAndConsent(current, body.payload.customerId, body.payload.preferences, body.payload.consent) };
        case 'segment-save': {
          const res = saveSegment(current, body.payload);
          return { state: res.state, meta: { segmentId: res.segment.id } };
        }
        case 'segment-delete':
          return { state: deleteSegment(current, body.payload.segmentId) };
        case 'ticket-create': {
          const res = createSupportTicket(current, body.payload);
          return { state: res.state, meta: { ticketId: res.ticket.id } };
        }
        case 'ticket-message':
          return { state: addSupportMessage(current, body.payload) };
        case 'ticket-update':
          return { state: updateSupportTicket(current, body.payload) };
        case 'template-save':
          return { state: saveSupportTemplate(current, body.payload) };
        case 'template-delete':
          return { state: deleteSupportTemplate(current, body.payload.templateId) };
        default:
          throw new CustomerError(`Unsupported customer/support action: ${body.action}`);
      }
    });

    return Response.json(result);
  } catch (error) {
    if (error instanceof CustomerError) {
      return Response.json(
        { error: error.message, ...(error.duplicates ? { duplicates: error.duplicates } : {}) },
        { status: error.status },
      );
    }
    console.error(error);
    return Response.json({ error: 'The local customer repository could not save your changes.' }, { status: 500 });
  }
}
