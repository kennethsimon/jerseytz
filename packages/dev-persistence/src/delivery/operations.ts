import { randomUUID } from 'node:crypto';
import { customerFullName, type OrdersState } from '../orders/model.ts';
import {
  detectZoneOverlaps,
  type DeliveryExceptionReason,
  type DeliveryProvider,
  type DeliveryProviderType,
  type DeliveryRate,
  type DeliveryRateType,
  type DeliverySettings,
  type DeliveryState,
  type DeliveryZone,
  type ShipmentRecord,
  type ShipmentStatus,
  type ZoneScope,
} from './model.ts';

export class DeliveryError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const natural = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 1_000_000_000;
const optNatural = (v: unknown): v is number | null => v === null || natural(v);

function nextSeq(state: DeliveryState, prefix: string): string {
  state.sequence += 1;
  return `${prefix}-${state.sequence}`;
}

export function saveZone(
  current: DeliveryState,
  input: {
    id?: string;
    name: string;
    description: string;
    scope: ZoneScope;
    regions: string[];
    districts: string[];
    wards: string[];
    priority: number;
    active: boolean;
    methods: string[];
    instructions: string;
  },
): { state: DeliveryState; zone: DeliveryZone } {
  const name = input.name.trim();
  if (!name) throw new DeliveryError('Enter a zone name.');
  if (!natural(input.priority)) throw new DeliveryError('Priority must be a non-negative integer.');
  if (input.scope === 'regions' && !input.regions.length)
    throw new DeliveryError('Select at least one region.');
  if (input.scope === 'districts' && !input.districts.length)
    throw new DeliveryError('Select at least one district.');
  if (input.scope === 'wards' && !input.wards.length)
    throw new DeliveryError('Select at least one ward or shehia.');

  const state = structuredClone(current);
  const idx = input.id ? state.zones.findIndex(z => z.id === input.id) : -1;
  if (state.zones.some((z, i) => z.name.toLowerCase() === name.toLowerCase() && i !== idx)) {
    throw new DeliveryError(`Delivery zone "${name}" already exists.`);
  }

  const now = new Date().toISOString();
  const zone: DeliveryZone = {
    id: idx >= 0 ? state.zones[idx].id : randomUUID(),
    name,
    description: input.description.trim().slice(0, 500),
    scope: input.scope,
    regions: [...new Set(input.regions.map(s => s.trim()).filter(Boolean))],
    districts: [...new Set(input.districts.map(s => s.trim()).filter(Boolean))],
    wards: [...new Set(input.wards.map(s => s.trim()).filter(Boolean))],
    priority: input.priority,
    active: input.active,
    methods: [...new Set(input.methods.map(s => s.trim()).filter(Boolean))],
    instructions: input.instructions.trim().slice(0, 500),
    updatedAt: now,
  };

  if (idx >= 0) state.zones[idx] = zone;
  else state.zones.push(zone);

  const overlaps = detectZoneOverlaps(state.zones);
  if (overlaps.length) {
    throw new DeliveryError(
      `Overlapping delivery zones detected (${overlaps[0].a.name} & ${overlaps[0].b.name}): ${overlaps[0].reason} Adjust priorities to resolve ambiguity.`,
    );
  }

  return { state, zone };
}

export function duplicateZone(current: DeliveryState, zoneId: string): DeliveryState {
  const state = structuredClone(current);
  const src = state.zones.find(z => z.id === zoneId);
  if (!src) throw new DeliveryError('Zone not found.', 404);
  state.zones.push({
    ...structuredClone(src),
    id: randomUUID(),
    name: `${src.name} (copy)`,
    active: false,
    updatedAt: new Date().toISOString(),
  });
  return state;
}

export function deleteZone(current: DeliveryState, zoneId: string): DeliveryState {
  const state = structuredClone(current);
  if (state.rates.some(r => r.zoneId === zoneId)) {
    throw new DeliveryError('Remove delivery rates assigned to this zone before deleting it.');
  }
  state.zones = state.zones.filter(z => z.id !== zoneId);
  return state;
}

export function saveRate(
  current: DeliveryState,
  input: {
    id?: string;
    name: string;
    zoneId: string;
    method: string;
    rateType: DeliveryRateType;
    amount: number;
    minOrderValue: number | null;
    maxOrderValue: number | null;
    minQuantity: number | null;
    maxQuantity: number | null;
    estimate: string;
    active: boolean;
  },
): DeliveryState {
  if (!input.name.trim()) throw new DeliveryError('Enter a rate name.');
  if (!current.zones.some(z => z.id === input.zoneId))
    throw new DeliveryError('Select a valid delivery zone.');
  if (!natural(input.amount))
    throw new DeliveryError('Delivery fee must be a non-negative whole TZS amount.');
  if (
    !optNatural(input.minOrderValue) ||
    !optNatural(input.maxOrderValue) ||
    !optNatural(input.minQuantity) ||
    !optNatural(input.maxQuantity)
  ) {
    throw new DeliveryError('Order value and quantity limits must be non-negative whole numbers.');
  }
  if (
    input.minOrderValue !== null &&
    input.maxOrderValue !== null &&
    input.minOrderValue > input.maxOrderValue
  ) {
    throw new DeliveryError('Minimum order value cannot exceed maximum order value.');
  }
  if (
    input.minQuantity !== null &&
    input.maxQuantity !== null &&
    input.minQuantity > input.maxQuantity
  ) {
    throw new DeliveryError('Minimum quantity cannot exceed maximum quantity.');
  }

  const state = structuredClone(current);
  const idx = input.id ? state.rates.findIndex(r => r.id === input.id) : -1;
  const rate: DeliveryRate = {
    id: idx >= 0 ? state.rates[idx].id : randomUUID(),
    name: input.name.trim(),
    zoneId: input.zoneId,
    method: input.method.trim() || 'Standard delivery',
    rateType: input.rateType,
    amount: input.rateType === 'free' ? 0 : input.amount,
    minOrderValue: input.minOrderValue,
    maxOrderValue: input.maxOrderValue,
    minQuantity: input.minQuantity,
    maxQuantity: input.maxQuantity,
    estimate: input.estimate.trim().slice(0, 120),
    active: input.active,
    updatedAt: new Date().toISOString(),
  };
  if (idx >= 0) state.rates[idx] = rate;
  else state.rates.push(rate);
  return state;
}

export function deleteRate(current: DeliveryState, rateId: string): DeliveryState {
  const state = structuredClone(current);
  state.rates = state.rates.filter(r => r.id !== rateId);
  return state;
}

export function saveProvider(
  current: DeliveryState,
  input: {
    id?: string;
    name: string;
    type: DeliveryProviderType;
    contactPerson: string;
    contactInfo: string;
    zoneIds: string[];
    trackingUrlTemplate: string;
    active: boolean;
    notes: string;
  },
): DeliveryState {
  if (!input.name.trim()) throw new DeliveryError('Enter a provider name.');
  const state = structuredClone(current);
  const idx = input.id ? state.providers.findIndex(p => p.id === input.id) : -1;
  const provider: DeliveryProvider = {
    id: idx >= 0 ? state.providers[idx].id : randomUUID(),
    name: input.name.trim(),
    type: input.type,
    contactPerson: input.contactPerson.trim().slice(0, 120),
    contactInfo: input.contactInfo.trim().slice(0, 160),
    zoneIds: input.zoneIds,
    trackingUrlTemplate: input.trackingUrlTemplate.trim().slice(0, 300),
    active: input.active,
    notes: input.notes.trim().slice(0, 500),
    updatedAt: new Date().toISOString(),
  };
  if (idx >= 0) state.providers[idx] = provider;
  else state.providers.push(provider);
  return state;
}

export function deleteProvider(current: DeliveryState, providerId: string): DeliveryState {
  const state = structuredClone(current);
  if (
    state.shipments.some(
      s => s.providerId === providerId && !['delivered', 'cancelled'].includes(s.status),
    )
  ) {
    throw new DeliveryError(
      'Complete or reassign active shipments using this provider before deleting it.',
    );
  }
  state.providers = state.providers.filter(p => p.id !== providerId);
  return state;
}

export function createShipment(
  currentDelivery: DeliveryState,
  orders: OrdersState,
  input: {
    orderId: string;
    providerId?: string;
    deliveryMethod?: string;
    trackingReference?: string;
    estimatedDelivery?: string;
    internalNotes?: string;
    items?: { orderItemId: string; quantity: number }[];
  },
): { delivery: DeliveryState; shipment: ShipmentRecord } {
  const order = orders.orders.find(o => o.id === input.orderId);
  if (!order) throw new DeliveryError('Order not found.', 404);
  if (order.status === 'cancelled' || order.status === 'archived') {
    throw new DeliveryError('Cannot create a shipment for a cancelled or archived order.');
  }

  const delivery = structuredClone(currentDelivery);
  const provider = input.providerId
    ? delivery.providers.find(p => p.id === input.providerId)
    : undefined;
  const requested = input.items?.length
    ? input.items
    : order.items.map(i => ({ orderItemId: i.id, quantity: i.quantity }));

  const items = requested.map(req => {
    const oi = order.items.find(i => i.id === req.orderItemId);
    if (!oi) throw new DeliveryError('Order item not found.');
    const alreadyShipped = delivery.shipments
      .filter(s => s.orderId === order.id && s.status !== 'cancelled')
      .flatMap(s => s.items)
      .filter(si => si.orderItemId === oi.id)
      .reduce((sum, si) => sum + si.quantity, 0);
    if (
      !natural(req.quantity) ||
      req.quantity <= 0 ||
      req.quantity > oi.quantity - alreadyShipped
    ) {
      throw new DeliveryError(
        `Shipment quantity for ${oi.snapshot.sku} exceeds remaining unshipped quantity (${oi.quantity - alreadyShipped}).`,
      );
    }
    return {
      orderItemId: oi.id,
      productName: oi.snapshot.productName,
      size: oi.snapshot.size,
      sku: oi.snapshot.sku,
      quantity: req.quantity,
      ...(oi.snapshot.personalization
        ? {
            personalization: `${oi.snapshot.personalization.name} #${oi.snapshot.personalization.number}`,
          }
        : {}),
    };
  });

  const now = new Date().toISOString();
  const shipment: ShipmentRecord = {
    id: randomUUID(),
    reference: nextSeq(delivery, 'SHP'),
    orderId: order.id,
    orderReference: order.reference,
    customerName: customerFullName(order.customer),
    customerPhone: order.customer.phone,
    address: { ...order.address },
    providerId: provider?.id ?? '',
    providerName: provider?.name ?? 'Unassigned',
    deliveryMethod:
      (input.deliveryMethod ?? order.address.method) || delivery.settings.defaultMethod,
    trackingReference: (input.trackingReference ?? '').trim().slice(0, 120),
    deliveryFee: order.deliveryFee,
    estimatedDelivery: (input.estimatedDelivery ?? '').trim().slice(0, 80),
    status: 'pending',
    items,
    events: [
      {
        id: randomUUID(),
        at: now,
        status: 'pending',
        title: 'Shipment created',
        detail: `${items.reduce((s, i) => s + i.quantity, 0)} unit(s) prepared.`,
        actor: 'Local development',
      },
    ],
    exceptions: [],
    proofOfDelivery: null,
    internalNotes: (input.internalNotes ?? '').trim().slice(0, 1000),
    dispatchedAt: null,
    deliveredAt: null,
    createdAt: now,
    updatedAt: now,
  };

  delivery.shipments.unshift(shipment);
  return { delivery, shipment };
}

const allowedShipmentTransitions: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
  pending: ['ready-to-dispatch', 'dispatched', 'cancelled'],
  'ready-to-dispatch': ['dispatched', 'cancelled'],
  dispatched: [
    'in-transit',
    'out-for-delivery',
    'delivered',
    'delivery-attempted',
    'failed',
    'returned-to-sender',
  ],
  'in-transit': [
    'out-for-delivery',
    'delivered',
    'delivery-attempted',
    'failed',
    'returned-to-sender',
  ],
  'out-for-delivery': ['delivered', 'delivery-attempted', 'failed', 'returned-to-sender'],
  'delivery-attempted': ['out-for-delivery', 'delivered', 'failed', 'returned-to-sender'],
  failed: ['out-for-delivery', 'returned-to-sender'],
  delivered: [],
  'returned-to-sender': [],
  cancelled: [],
};

export function transitionShipmentStatus(
  currentDelivery: DeliveryState,
  input: {
    shipmentId: string;
    nextStatus: ShipmentStatus;
    trackingReference?: string;
    providerId?: string;
    note?: string;
    proofOfDelivery?: { recipient: string; notes: string };
  },
): DeliveryState {
  const delivery = structuredClone(currentDelivery);
  const shipment = delivery.shipments.find(s => s.id === input.shipmentId);
  if (!shipment) throw new DeliveryError('Shipment not found.', 404);
  if (!allowedShipmentTransitions[shipment.status].includes(input.nextStatus)) {
    throw new DeliveryError(
      `Cannot transition shipment from ${shipment.status} to ${input.nextStatus}.`,
    );
  }

  const now = new Date().toISOString();
  shipment.status = input.nextStatus;
  if (input.trackingReference !== undefined)
    shipment.trackingReference = input.trackingReference.trim().slice(0, 120);
  if (input.providerId !== undefined) {
    const p = delivery.providers.find(row => row.id === input.providerId);
    shipment.providerId = p?.id ?? '';
    shipment.providerName = p?.name ?? 'Unassigned';
  }
  if (input.nextStatus === 'dispatched' && !shipment.dispatchedAt) shipment.dispatchedAt = now;
  if (input.nextStatus === 'delivered') {
    shipment.deliveredAt = now;
    if (input.proofOfDelivery) {
      shipment.proofOfDelivery = {
        recipient: input.proofOfDelivery.recipient.trim(),
        deliveredAt: now,
        notes: input.proofOfDelivery.notes.trim(),
      };
    }
  }
  shipment.updatedAt = now;
  shipment.events.unshift({
    id: randomUUID(),
    at: now,
    status: input.nextStatus,
    title: `Shipment ${input.nextStatus.replaceAll('-', ' ')}`,
    detail:
      input.note?.trim() ||
      (shipment.trackingReference ? `Tracking ${shipment.trackingReference}` : ''),
    actor: 'Local development',
  });
  return delivery;
}

export function recordDeliveryException(
  currentDelivery: DeliveryState,
  input: {
    shipmentId: string;
    reason: DeliveryExceptionReason;
    notes: string;
    nextAttemptDate?: string;
  },
): DeliveryState {
  if (!input.notes.trim())
    throw new DeliveryError('Provide notes explaining the delivery exception.');
  const delivery = structuredClone(currentDelivery);
  const shipment = delivery.shipments.find(s => s.id === input.shipmentId);
  if (!shipment) throw new DeliveryError('Shipment not found.', 404);
  if (shipment.status === 'delivered' || shipment.status === 'cancelled') {
    throw new DeliveryError(
      'Cannot record a delivery exception on a delivered or cancelled shipment.',
    );
  }
  const now = new Date().toISOString();
  shipment.status = 'delivery-attempted';
  shipment.exceptions.unshift({
    id: randomUUID(),
    at: now,
    reason: input.reason,
    notes: input.notes.trim().slice(0, 500),
    nextAttemptDate: (input.nextAttemptDate ?? '').trim(),
  });
  shipment.events.unshift({
    id: randomUUID(),
    at: now,
    status: 'delivery-attempted',
    title: `Delivery exception (${input.reason})`,
    detail: input.notes.trim(),
    actor: 'Local development',
  });
  shipment.updatedAt = now;
  return delivery;
}

export function updateDeliverySettings(
  current: DeliveryState,
  settings: DeliverySettings,
): DeliveryState {
  if (settings.pickupEnabled && (!settings.pickupLocation.trim() || !settings.pickupHours.trim())) {
    throw new DeliveryError('Configure pickup location and hours before enabling customer pickup.');
  }
  const next = structuredClone(current);
  next.settings = structuredClone(settings);
  return next;
}
