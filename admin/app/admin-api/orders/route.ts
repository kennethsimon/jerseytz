import { boundedBody } from '../../../lib/catalogue/request';
import { InventoryError } from '../../../lib/inventory/operations';
import {
  addOrderNote,
  archiveOrder,
  cancelOrder,
  createOrder,
  createReturnRequest,
  deleteDraft,
  dispatchFulfillment,
  duplicateDraft,
  markOrderDelivered,
  OrderError,
  recordManualPayment,
  recordPersonalizationDamage,
  saveDraft,
  startProcessingOrder,
  updateOrderDelivery,
  updateOrderFulfillmentProgress,
  updatePersonalizationJob,
  updateReturnRequest,
} from '../../../lib/orders/operations';
import { adminOrdersRepository } from '../../../lib/orders/server';

export async function GET() {
  const { catalogue: catRepo, inventory: invRepo, orders: ordRepo } = adminOrdersRepository('orders:read');
  const [catalogue, orders] = await Promise.all([catRepo.read(), ordRepo.read()]);
  const inventory = await invRepo.read(catalogue);
  return Response.json({ orders, inventory, catalogue });
}

export async function POST(request: Request) {
  const { catalogue: catRepo, orders: ordRepo } = adminOrdersRepository('orders:write');
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'This write must originate from the admin app.' }, { status: 403 });
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return Response.json({ error: 'Expected JSON payload.' }, { status: 415 });
  }

  try {
    const raw = await boundedBody(request, 8 * 1024 * 1024);
    let body;
    try { body = JSON.parse(new TextDecoder().decode(raw)); }
    catch { throw new OrderError('Invalid JSON payload.'); }
    if (!body || typeof body.revision !== 'number' || typeof body.action !== 'string') {
      throw new OrderError('Missing order revision or action.');
    }

    const catalogue = await catRepo.read();
    const result = await ordRepo.mutate(body.revision, catalogue, (orders, inventory) => {
      switch (body.action) {
        case 'draft-save': {
          const res = saveDraft(orders, body.payload);
          return { orders: res.state, inventory, meta: { draftId: res.draft.id } };
        }
        case 'draft-duplicate': {
          const res = duplicateDraft(orders, body.payload.draftId);
          return { orders: res.state, inventory, meta: { draftId: res.draft.id } };
        }
        case 'draft-delete':
          return { orders: deleteDraft(orders, body.payload.draftId), inventory };
        case 'order-create': {
          const res = createOrder(orders, inventory, catalogue, body.payload);
          return { orders: res.orders, inventory: res.inventory, meta: { orderId: res.order.id } };
        }
        case 'payment-record':
          return recordManualPayment(orders, inventory, catalogue, body.payload);
        case 'order-start-processing':
          return startProcessingOrder(orders, inventory, catalogue, body.payload.orderId);
        case 'order-bulk-process': {
          let curO = orders, curI = inventory;
          for (const orderId of body.payload.orderIds as string[]) {
            const res = startProcessingOrder(curO, curI, catalogue, orderId);
            curO = res.orders; curI = res.inventory;
          }
          return { orders: curO, inventory: curI };
        }
        case 'order-bulk-archive': {
          let curO = orders;
          for (const orderId of body.payload.orderIds as string[]) {
            curO = archiveOrder(curO, orderId);
          }
          return { orders: curO, inventory };
        }
        case 'fulfillment-progress':
          return { orders: updateOrderFulfillmentProgress(orders, body.payload), inventory };
        case 'fulfillment-dispatch':
          return dispatchFulfillment(orders, inventory, catalogue, body.payload);
        case 'fulfillment-deliver':
          return { orders: markOrderDelivered(orders, body.payload.orderId), inventory };
        case 'job-update':
          return { orders: updatePersonalizationJob(orders, body.payload), inventory };
        case 'job-damage':
          return recordPersonalizationDamage(orders, inventory, body.payload);
        case 'order-cancel':
          return cancelOrder(orders, inventory, body.payload);
        case 'order-note':
          return { orders: addOrderNote(orders, body.payload.orderId, body.payload.text), inventory };
        case 'order-delivery':
          return { orders: updateOrderDelivery(orders, body.payload.orderId, body.payload.address), inventory };
        case 'order-archive':
          return { orders: archiveOrder(orders, body.payload.orderId), inventory };
        case 'return-create': {
          const res = createReturnRequest(orders, body.payload);
          return { orders: res.orders, inventory, meta: { returnId: res.returnRequest.id } };
        }
        case 'return-update':
          return updateReturnRequest(orders, inventory, body.payload);
        default:
          throw new OrderError(`Unsupported order action: ${body.action}`);
      }
    });

    return Response.json(result);
  } catch (error) {
    if (error instanceof OrderError || error instanceof InventoryError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return Response.json({ error: 'The local orders repository could not save your changes.' }, { status: 500 });
  }
}
