import type { OrderAddress } from '../orders/model.ts';

export const zoneScopes = [
  ['country', 'Entire country (Tanzania)'],
  ['regions', 'Selected regions'],
  ['districts', 'Selected districts'],
  ['wards', 'Selected wards / shehias'],
] as const;
export type ZoneScope = typeof zoneScopes[number][0];

export const rateTypes = [
  ['flat', 'Flat delivery fee'],
  ['free', 'Free delivery'],
  ['order-value', 'Order-value-based fee'],
  ['quantity', 'Quantity-based fee'],
] as const;
export type DeliveryRateType = typeof rateTypes[number][0];

export const providerTypes = [
  ['internal', 'Internal delivery team'],
  ['courier', 'Independent courier'],
  ['3pl', 'Third-party logistics (3PL)'],
  ['pickup', 'Customer pickup'],
] as const;
export type DeliveryProviderType = typeof providerTypes[number][0];

export const shipmentStatuses = [
  ['pending', 'Pending'],
  ['ready-to-dispatch', 'Ready to dispatch'],
  ['dispatched', 'Dispatched'],
  ['in-transit', 'In transit'],
  ['out-for-delivery', 'Out for delivery'],
  ['delivered', 'Delivered'],
  ['delivery-attempted', 'Delivery attempted'],
  ['failed', 'Failed'],
  ['returned-to-sender', 'Returned to sender'],
  ['cancelled', 'Cancelled'],
] as const;
export type ShipmentStatus = typeof shipmentStatuses[number][0];

export const exceptionReasons = [
  ['customer-unavailable', 'Customer unavailable'],
  ['incorrect-address', 'Incorrect address'],
  ['unreachable', 'Unreachable customer'],
  ['refused', 'Delivery refused'],
  ['damaged', 'Shipment damaged'],
  ['lost', 'Shipment lost'],
  ['other', 'Other'],
] as const;
export type DeliveryExceptionReason = typeof exceptionReasons[number][0];

export type DeliveryZone = {
  id: string;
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
  updatedAt: string;
};

export type DeliveryRate = {
  id: string;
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
  updatedAt: string;
};

export type DeliveryProvider = {
  id: string;
  name: string;
  type: DeliveryProviderType;
  contactPerson: string;
  contactInfo: string;
  zoneIds: string[];
  trackingUrlTemplate: string;
  active: boolean;
  notes: string;
  updatedAt: string;
};

export type ShipmentEvent = {
  id: string;
  at: string;
  status: ShipmentStatus;
  title: string;
  detail: string;
  actor: string;
};

export type DeliveryException = {
  id: string;
  at: string;
  reason: DeliveryExceptionReason;
  notes: string;
  nextAttemptDate: string;
};

export type ShipmentItem = {
  orderItemId: string;
  productName: string;
  size: string;
  sku: string;
  quantity: number;
  personalization?: string;
};

export type ShipmentRecord = {
  id: string;
  reference: string;
  orderId: string;
  orderReference: string;
  customerName: string;
  customerPhone: string;
  address: OrderAddress;
  providerId: string;
  providerName: string;
  deliveryMethod: string;
  trackingReference: string;
  deliveryFee: number;
  estimatedDelivery: string;
  status: ShipmentStatus;
  items: ShipmentItem[];
  events: ShipmentEvent[];
  exceptions: DeliveryException[];
  proofOfDelivery: { recipient: string; deliveredAt: string; notes: string } | null;
  internalNotes: string;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DeliverySettings = {
  enabledMethods: string[];
  defaultMethod: string;
  defaultDispatchLocationId: string;
  pickupEnabled: boolean;
  pickupLocation: string;
  pickupHours: string;
  pickupInstructions: string;
  pickupContact: string;
  defaultInstructions: string;
  exceptionGuidance: string;
  prepDays: number;
  personalizationExtraDays: number;
};

export type DeliveryState = {
  revision: number;
  sequence: number;
  zones: DeliveryZone[];
  rates: DeliveryRate[];
  providers: DeliveryProvider[];
  shipments: ShipmentRecord[];
  settings: DeliverySettings;
  processedKeys: string[];
};

export function initialDeliveryState(): DeliveryState {
  return {
    revision: 0,
    sequence: 1000,
    zones: [],
    rates: [],
    providers: [],
    shipments: [],
    settings: {
      enabledMethods: ['Standard delivery', 'Express delivery'],
      defaultMethod: 'Standard delivery',
      defaultDispatchLocationId: 'dev-main',
      pickupEnabled: false,
      pickupLocation: '',
      pickupHours: '',
      pickupInstructions: '',
      pickupContact: '',
      defaultInstructions: '',
      exceptionGuidance: 'Contact the customer to confirm address details before scheduling a re-attempt.',
      prepDays: 1,
      personalizationExtraDays: 1,
    },
    processedKeys: [],
  };
}

const scopeSpecificity: Record<ZoneScope, number> = {
  wards: 4,
  districts: 3,
  regions: 2,
  country: 1,
};

const norm = (s: string) => s.trim().toLowerCase();

export function zoneMatchesLocation(zone: DeliveryZone, loc: { region: string; district: string; ward?: string }): boolean {
  if (!zone.active) return false;
  if (zone.scope === 'country') return !!loc.region.trim();
  if (zone.scope === 'regions') return zone.regions.some(r => norm(r) === norm(loc.region));
  if (zone.scope === 'districts') return zone.districts.some(d => norm(d) === norm(loc.district));
  if (zone.scope === 'wards') return !!loc.ward && zone.wards.some(w => norm(w) === norm(loc.ward!));
  return false;
}

export function detectZoneOverlaps(zones: readonly DeliveryZone[]): { a: DeliveryZone; b: DeliveryZone; reason: string }[] {
  const active = zones.filter(z => z.active);
  const overlaps: { a: DeliveryZone; b: DeliveryZone; reason: string }[] = [];
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i], b = active[j];
      if (a.scope !== b.scope) continue;
      if (a.scope === 'country' && a.priority === b.priority) {
        overlaps.push({ a, b, reason: 'Two active country-wide zones share the same priority.' });
      } else if (a.scope === 'regions' && a.priority === b.priority && a.regions.some(r => b.regions.some(br => norm(br) === norm(r)))) {
        overlaps.push({ a, b, reason: 'Overlapping regions with identical priority.' });
      } else if (a.scope === 'districts' && a.priority === b.priority && a.districts.some(d => b.districts.some(bd => norm(bd) === norm(d)))) {
        overlaps.push({ a, b, reason: 'Overlapping districts with identical priority.' });
      } else if (a.scope === 'wards' && a.priority === b.priority && a.wards.some(w => b.wards.some(bw => norm(bw) === norm(w)))) {
        overlaps.push({ a, b, reason: 'Overlapping wards/shehias with identical priority.' });
      }
    }
  }
  return overlaps;
}

export type CalculatedRateOption = {
  rate: DeliveryRate;
  charge: number;
  eligible: boolean;
  ineligibleReason?: string;
};

/** Centralized deterministic delivery zone & rate calculator shared across Admin preview, Manual orders, and Storefront Checkout. */
export function calculateDeliveryOptions(
  state: DeliveryState,
  input: { region: string; district: string; ward?: string; subtotal: number; quantity: number },
): {
  matchedZone: DeliveryZone | null;
  eligible: CalculatedRateOption[];
  ineligible: CalculatedRateOption[];
} {
  const matchingZones = state.zones
    .filter(z => zoneMatchesLocation(z, input))
    .sort((a, b) => scopeSpecificity[b.scope] - scopeSpecificity[a.scope] || b.priority - a.priority || a.name.localeCompare(b.name));

  const matchedZone = matchingZones[0] ?? null;
  if (!matchedZone) return { matchedZone: null, eligible: [], ineligible: [] };

  const zoneRates = state.rates.filter(r => r.zoneId === matchedZone.id && r.active);
  const eligible: CalculatedRateOption[] = [];
  const ineligible: CalculatedRateOption[] = [];

  for (const rate of zoneRates) {
    let reason: string | undefined;
    if (rate.minOrderValue !== null && input.subtotal < rate.minOrderValue) {
      reason = `Requires minimum subtotal of TZS ${rate.minOrderValue.toLocaleString('en-TZ')}.`;
    } else if (rate.maxOrderValue !== null && input.subtotal > rate.maxOrderValue) {
      reason = `Exceeds maximum subtotal of TZS ${rate.maxOrderValue.toLocaleString('en-TZ')}.`;
    } else if (rate.minQuantity !== null && input.quantity < rate.minQuantity) {
      reason = `Requires at least ${rate.minQuantity} item${rate.minQuantity === 1 ? '' : 's'}.`;
    } else if (rate.maxQuantity !== null && input.quantity > rate.maxQuantity) {
      reason = `Limited to at most ${rate.maxQuantity} item${rate.maxQuantity === 1 ? '' : 's'}.`;
    }

    const charge = rate.rateType === 'free' ? 0
      : rate.rateType === 'quantity' ? rate.amount * Math.max(1, input.quantity)
        : rate.amount;

    const option: CalculatedRateOption = { rate, charge, eligible: !reason, ineligibleReason: reason };
    if (option.eligible) eligible.push(option);
    else ineligible.push(option);
  }

  eligible.sort((a, b) => a.charge - b.charge);
  return { matchedZone, eligible, ineligible };
}

export function summarizeDelivery(state: DeliveryState) {
  return {
    awaitingDispatch: state.shipments.filter(s => s.status === 'pending').length,
    readyToDispatch: state.shipments.filter(s => s.status === 'ready-to-dispatch').length,
    inTransit: state.shipments.filter(s => s.status === 'dispatched' || s.status === 'in-transit').length,
    outForDelivery: state.shipments.filter(s => s.status === 'out-for-delivery').length,
    delivered: state.shipments.filter(s => s.status === 'delivered').length,
    exceptions: state.shipments.filter(s => s.status === 'delivery-attempted' || s.status === 'failed' || s.status === 'returned-to-sender').length,
  };
}
