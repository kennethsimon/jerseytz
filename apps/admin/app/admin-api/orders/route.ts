import type { GranularPermission } from '@jerseytz/contracts';
import { authorizeStaffApi } from '../../../lib/api-guard';
import { catalogueDirectory } from '../../../lib/catalogue/repository';
import { boundedBody } from '../../../lib/catalogue/request';
import { evaluateBasketDiscounts } from '../../../lib/discounts/model';
import {
  recordOrderDiscountRedemptions,
  voidOrderDiscountRedemptions,
} from '../../../lib/discounts/operations';
import { localDiscountsRepository } from '../../../lib/discounts/repository';
import { InventoryError } from '../../../lib/inventory/operations';
import { activeFlashSaleIdSet } from '../../../lib/marketing/model';
import { localMarketingRepository } from '../../../lib/marketing/repository';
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

const ACTION_PERMISSIONS: Record<string, readonly GranularPermission[]> = {
  'draft-save': ['orders.create', 'orders.update'],
  'draft-duplicate': ['orders.create'],
  'draft-delete': ['orders.update', 'orders.cancel'],
  'order-create': ['orders.create'],
  'payment-record': ['payments.record_manual'],
  'order-start-processing': ['orders.manage_status', 'fulfillment.prepare'],
  'order-bulk-process': ['orders.manage_status', 'fulfillment.prepare'],
  'order-bulk-archive': ['orders.update'],
  'fulfillment-progress': ['fulfillment.prepare'],
  'fulfillment-dispatch': ['fulfillment.dispatch'],
  'fulfillment-deliver': ['fulfillment.update_tracking', 'fulfillment.dispatch'],
  'job-update': ['personalization.process', 'personalization.quality_control', 'personalization.assign'],
  'job-damage': ['personalization.quality_control', 'inventory.adjust'],
  'order-cancel': ['orders.cancel'],
  'order-note': ['orders.update'],
  'order-delivery': ['orders.update', 'fulfillment.update_tracking'],
  'order-archive': ['orders.update'],
  'return-create': ['orders.update', 'fulfillment.manage_exceptions'],
  'return-update': ['orders.manage_status', 'fulfillment.manage_exceptions'],
};

export async function GET() {
  const guard = await authorizeStaffApi([
    'orders.read',
    'fulfillment.read',
    'personalization.read',
  ]);
  if (!guard.ok) return guard.response;

  const { catalogue: catRepo, inventory: invRepo, orders: ordRepo } =
    adminOrdersRepository('orders:read');
  const [catalogue, orders] = await Promise.all([catRepo.read(), ordRepo.read()]);
  const inventory = await invRepo.read(catalogue);
  return Response.json({ orders, inventory, catalogue });
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'This write must originate from the admin app.' }, { status: 403 });
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return Response.json({ error: 'Expected JSON payload.' }, { status: 415 });
  }

  try {
    const raw = await boundedBody(request, 8 * 1024 * 1024);
    let body;
    try {
      body = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      throw new OrderError('Invalid JSON payload.');
    }
    if (!body || typeof body.revision !== 'number' || typeof body.action !== 'string') {
      throw new OrderError('Missing order revision or action.');
    }

    const perms = ACTION_PERMISSIONS[body.action];
    if (!perms) {
      throw new OrderError(`Unsupported order action: ${body.action}`);
    }

    const itemLocations: (string | undefined)[] = Array.isArray(body.payload?.items)
      ? body.payload.items.map((it: { locationId?: string }) => it?.locationId)
      : [];
    const guard = await authorizeStaffApi(perms, {
      locationIds: [body.payload?.locationId, ...itemLocations],
    });
    if (!guard.ok) return guard.response;

    const { catalogue: catRepo, orders: ordRepo } = adminOrdersRepository('orders:write');
    const dir = catalogueDirectory(process.cwd());
    const discRepo = localDiscountsRepository(dir);
    const mktRepo = localMarketingRepository(dir);
    const [catalogue, discountsState, marketingState] = await Promise.all([
      catRepo.read(),
      discRepo.read(),
      mktRepo.read(),
    ]);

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
          const payload = { ...body.payload };
          if (typeof payload.discountCode === 'string' && payload.discountCode.trim()) {
            const evalLines = (
              payload.items as {
                id?: string;
                productId: string;
                variantId: string;
                quantity: number;
                personalization?: { name: string; number: string };
              }[]
            ).map((it, idx) => {
              const p = catalogue.products.find(pr => pr.id === it.productId);
              const v = p?.variants.find(vr => vr.id === it.variantId);
              const hasPrint = !!(
                it.personalization &&
                (it.personalization.name?.trim() || it.personalization.number?.trim())
              );
              return {
                lineId: it.id || `line-${idx}`,
                productId: it.productId,
                variantId: it.variantId,
                quantity: it.quantity,
                unitPrice: v?.price ?? p?.price ?? 0,
                personalizationFee: hasPrint && p?.personalization.enabled ? p.personalization.fee : 0,
              };
            });
            const evalRes = evaluateBasketDiscounts({
              catalogue,
              discountsState,
              lines: evalLines,
              codes: [payload.discountCode],
              deliveryFee: payload.address?.deliveryFee ?? 0,
              activeFlashSaleIds: activeFlashSaleIdSet(marketingState),
            });
            if (evalRes.rejected.length > 0 && evalRes.applied.length === 0) {
              throw new OrderError(evalRes.rejected[0].message);
            }
            payload.discountTotal = (payload.discountTotal ?? 0) + evalRes.merchandiseDiscount;
            if (payload.address) {
              payload.address = { ...payload.address, deliveryFee: evalRes.finalDeliveryFee };
            }
            payload.appliedDiscounts = evalRes.applied;
          }
          const res = createOrder(orders, inventory, catalogue, payload);
          return {
            orders: res.orders,
            inventory: res.inventory,
            meta: {
              orderId: res.order.id,
              orderRef: res.order.reference,
              appliedDiscounts: res.order.appliedDiscounts,
            },
          };
        }
        case 'payment-record':
          return recordManualPayment(orders, inventory, catalogue, body.payload);
        case 'order-start-processing':
          return startProcessingOrder(orders, inventory, catalogue, body.payload.orderId);
        case 'order-bulk-process': {
          let curO = orders,
            curI = inventory;
          for (const orderId of body.payload.orderIds as string[]) {
            const res = startProcessingOrder(curO, curI, catalogue, orderId);
            curO = res.orders;
            curI = res.inventory;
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
          return {
            orders: updateOrderDelivery(orders, body.payload.orderId, body.payload.address),
            inventory,
          };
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

    if (
      body.action === 'order-create' &&
      Array.isArray(result.meta?.appliedDiscounts) &&
      result.meta.appliedDiscounts.length > 0
    ) {
      const curDisc = await discRepo.read();
      const created = result.orders.orders.find(o => o.id === result.meta?.orderId);
      if (created) {
        await discRepo.mutate(curDisc.revision, state => ({
          state: recordOrderDiscountRedemptions(state, {
            orderId: created.id,
            orderReference: created.reference,
            customerId: created.customer.accountId,
            customerContactKey: created.customer.phone || created.customer.email,
            applied: created.appliedDiscounts ?? [],
          }),
        }));
      }
    }

    if (body.action === 'order-cancel' && body.payload?.orderId) {
      const curDisc = await discRepo.read();
      await discRepo.mutate(curDisc.revision, state => ({
        state: voidOrderDiscountRedemptions(
          state,
          String(body.payload.orderId),
          'Order cancelled in Admin',
        ),
      }));
    }

    return Response.json(result);
  } catch (error) {
    if (error instanceof OrderError || error instanceof InventoryError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return Response.json(
      { error: 'The local orders repository could not save your changes.' },
      { status: 500 },
    );
  }
}
