import type { GranularPermission } from '@jerseytz/contracts';
import { authorizeStaffApi } from '../../../lib/api-guard';
import { boundedBody } from '../../../lib/catalogue/request';
import {
  createShipment,
  deleteProvider,
  deleteRate,
  deleteZone,
  DeliveryError,
  duplicateZone,
  recordDeliveryException,
  saveProvider,
  saveRate,
  saveZone,
  transitionShipmentStatus,
  updateDeliverySettings,
} from '../../../lib/delivery/operations';
import { adminDeliveryRepository } from '../../../lib/delivery/server';

const ACTION_PERMISSIONS: Record<string, readonly GranularPermission[]> = {
  'zone-save': ['settings.manage', 'fulfillment.prepare'],
  'zone-duplicate': ['settings.manage', 'fulfillment.prepare'],
  'zone-delete': ['settings.manage'],
  'rate-save': ['settings.manage', 'fulfillment.prepare'],
  'rate-delete': ['settings.manage'],
  'provider-save': ['settings.manage', 'integrations.manage'],
  'provider-delete': ['settings.manage', 'integrations.manage'],
  'shipment-create': ['fulfillment.dispatch'],
  'shipment-transition': ['fulfillment.update_tracking', 'fulfillment.dispatch'],
  'shipment-exception': ['fulfillment.manage_exceptions'],
  'settings-save': ['settings.manage'],
};

export async function GET() {
  const guard = await authorizeStaffApi(['fulfillment.read', 'settings.read']);
  if (!guard.ok) return guard.response;

  const { delivery: delRepo, orders: ordRepo } = adminDeliveryRepository('delivery:read');
  const [delivery, orders] = await Promise.all([delRepo.read(), ordRepo.read()]);
  return Response.json({ delivery, orders });
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'This write must originate from the admin app.' }, { status: 403 });
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return Response.json({ error: 'Expected JSON payload.' }, { status: 415 });
  }
  try {
    const raw = await boundedBody(request, 4 * 1024 * 1024);
    let body;
    try {
      body = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      throw new DeliveryError('Invalid JSON payload.');
    }
    if (!body || typeof body.revision !== 'number' || typeof body.action !== 'string') {
      throw new DeliveryError('Missing delivery revision or action.');
    }

    const perms = ACTION_PERMISSIONS[body.action];
    if (!perms) {
      throw new DeliveryError(`Unsupported delivery action: ${body.action}`);
    }
    const guard = await authorizeStaffApi(perms);
    if (!guard.ok) return guard.response;

    const { delivery: delRepo, orders: ordRepo } = adminDeliveryRepository('delivery:write');
    const orders = await ordRepo.read();
    const result = await delRepo.mutate(body.revision, current => {
      switch (body.action) {
        case 'zone-save': {
          const res = saveZone(current, body.payload);
          return { state: res.state, meta: { zoneId: res.zone.id } };
        }
        case 'zone-duplicate':
          return { state: duplicateZone(current, body.payload.zoneId) };
        case 'zone-delete':
          return { state: deleteZone(current, body.payload.zoneId) };
        case 'rate-save':
          return { state: saveRate(current, body.payload) };
        case 'rate-delete':
          return { state: deleteRate(current, body.payload.rateId) };
        case 'provider-save':
          return { state: saveProvider(current, body.payload) };
        case 'provider-delete':
          return { state: deleteProvider(current, body.payload.providerId) };
        case 'shipment-create': {
          const res = createShipment(current, orders, body.payload);
          return { state: res.delivery, meta: { shipmentId: res.shipment.id } };
        }
        case 'shipment-transition':
          return { state: transitionShipmentStatus(current, body.payload) };
        case 'shipment-exception':
          return { state: recordDeliveryException(current, body.payload) };
        case 'settings-save':
          return { state: updateDeliverySettings(current, body.payload) };
        default:
          throw new DeliveryError(`Unsupported delivery action: ${body.action}`);
      }
    });
    return Response.json(result);
  } catch (error) {
    if (error instanceof DeliveryError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return Response.json(
      { error: 'The local delivery repository could not save your changes.' },
      { status: 500 },
    );
  }
}
