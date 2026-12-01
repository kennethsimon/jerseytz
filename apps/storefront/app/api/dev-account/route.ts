import { storefrontCatalogueDirectory } from '../../../lib/local-catalogue';
import { localRepository } from '../../../../admin/lib/catalogue/repository';
import { localCustomersRepository } from '../../../../admin/lib/customers/repository';
import { addSupportMessage, createSupportTicket, CustomerError } from '../../../../admin/lib/customers/operations';
import { sanitizeTicketForCustomer } from '../../../../admin/lib/customers/model';
import { localOrdersRepository } from '../../../../admin/lib/orders/repository';
import { createReturnRequest, OrderError } from '../../../../admin/lib/orders/operations';

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== 'development') return new Response(null, { status: 404 });
  const dir = storefrontCatalogueDirectory();
  const [customers, orders] = await Promise.all([
    localCustomersRepository(dir).read(),
    localOrdersRepository(dir).read(),
  ]);
  const customerId = new URL(request.url).searchParams.get('customerId') || customers.customers[0]?.id;
  if (!customerId) return Response.json({ tickets: [], returns: [] });

  // Customer-facing projection strictly strips internal notes, priority, and staff discussions
  const tickets = customers.tickets.filter(t => t.customerId === customerId).map(sanitizeTicketForCustomer);
  const returns = orders.returns.filter(r => {
    const order = orders.orders.find(o => o.id === r.orderId);
    return order?.customer.accountId === customerId;
  });
  return Response.json({ tickets, returns, customerId });
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== 'development') return new Response(null, { status: 404 });
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  try {
    const body = await request.json();
    const dir = storefrontCatalogueDirectory();

    if (body.action === 'return-request') {
      const catRepo = localRepository(dir);
      const ordRepo = localOrdersRepository(dir);
      const [catalogue, currentOrders] = await Promise.all([catRepo.read(), ordRepo.read()]);
      const res = await ordRepo.mutate(currentOrders.revision, catalogue, (orders, inv) => {
        const created = createReturnRequest(orders, body.payload);
        return { orders: created.orders, inventory: inv, meta: { reference: created.returnRequest.reference } };
      });
      return Response.json({ ok: true, reference: res.meta?.reference });
    }

    if (body.action === 'support-create') {
      const custRepo = localCustomersRepository(dir);
      const current = await custRepo.read();
      const res = await custRepo.mutate(current.revision, state => {
        const created = createSupportTicket(state, { ...body.payload, source: 'website', fromCustomer: true });
        return { state: created.state, meta: { ticket: sanitizeTicketForCustomer(created.ticket) } };
      });
      return Response.json({ ok: true, ticket: res.meta?.ticket });
    }

    if (body.action === 'support-reply') {
      const custRepo = localCustomersRepository(dir);
      const current = await custRepo.read();
      const res = await custRepo.mutate(current.revision, state => {
        const next = addSupportMessage(state, { ticketId: body.payload.ticketId, kind: 'customer', body: body.payload.body });
        const ticket = next.tickets.find(t => t.id === body.payload.ticketId);
        return { state: next, meta: { ticket: ticket ? sanitizeTicketForCustomer(ticket) : null } };
      });
      return Response.json({ ok: true, ticket: res.meta?.ticket });
    }

    return Response.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (error) {
    if (error instanceof CustomerError || error instanceof OrderError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Request failed.' }, { status: 500 });
  }
}
