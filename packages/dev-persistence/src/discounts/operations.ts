import { randomBytes, randomUUID } from 'node:crypto';
import {
  defaultBuyXGetY,
  defaultEligibility,
  discountMethods,
  discountRecordStatuses,
  discountTypes,
  normalizeDiscountCode,
  type AppliedOrderDiscountSnapshot,
  type Discount,
  type DiscountCombinations,
  type DiscountEligibility,
  type DiscountMethod,
  type DiscountRecordStatus,
  type DiscountRedemption,
  type DiscountsState,
  type DiscountType,
  type DiscountUsageLimits,
  type BuyXGetYConfig,
} from './model.ts';

export class DiscountError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const natural = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 1_000_000_000;

export function generatePromoCode(prefix = 'JTZ'): string {
  const clean =
    prefix
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 6) || 'JTZ';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) suffix += chars[bytes[i] % chars.length];
  return `${clean}-${suffix}`;
}

export type SaveDiscountInput = {
  id?: string;
  name: string;
  title?: string;
  code?: string;
  description?: string;
  method: DiscountMethod;
  type: DiscountType;
  value: number;
  maxDeliveryFeeCovered?: number | null;
  bxgy?: Partial<BuyXGetYConfig>;
  eligibility?: Partial<DiscountEligibility>;
  usageLimits?: Partial<DiscountUsageLimits>;
  combinations?: Partial<DiscountCombinations>;
  status?: DiscountRecordStatus;
  startAt: string;
  endAt?: string | null;
  campaignId?: string;
  flashSaleId?: string;
};

export function saveDiscount(
  current: DiscountsState,
  input: SaveDiscountInput,
): { state: DiscountsState; discount: Discount } {
  const name = input.name?.trim() ?? '';
  if (!name) throw new DiscountError('Enter an internal discount name.');
  if (!discountMethods.some(([id]) => id === input.method))
    throw new DiscountError('Select a valid discount method.');
  if (!discountTypes.some(([id]) => id === input.type))
    throw new DiscountError('Select a valid discount type.');

  const status: DiscountRecordStatus = input.status ?? 'active';
  if (!discountRecordStatuses.some(([id]) => id === status))
    throw new DiscountError('Select a valid discount status.');

  const code =
    input.method === 'code'
      ? normalizeDiscountCode(input.code ?? '')
      : normalizeDiscountCode(input.code ?? '');
  if (input.method === 'code') {
    if (!code || code.length < 3 || code.length > 32 || !/^[A-Z0-9_-]+$/.test(code)) {
      throw new DiscountError(
        'Discount code must be 3–32 characters using letters, numbers, hyphens or underscores.',
      );
    }
    const duplicate = current.discounts.find(
      d =>
        d.id !== input.id &&
        d.status !== 'archived' &&
        d.code &&
        normalizeDiscountCode(d.code) === code,
    );
    if (duplicate) {
      throw new DiscountError(`Discount code "${code}" is already used by "${duplicate.name}".`);
    }
  }

  // Validate discount value
  const value = Math.floor(Number(input.value ?? 0));
  if (input.type === 'percentage-products' || input.type === 'percentage-order') {
    if (!Number.isSafeInteger(value) || value < 1 || value > 100) {
      throw new DiscountError('Percentage discount must be between 1% and 100%.');
    }
  } else if (input.type === 'fixed-products' || input.type === 'fixed-order') {
    if (!natural(value) || value < 1) {
      throw new DiscountError('Fixed TZS discount must be a positive whole amount.');
    }
  } else if (!natural(value)) {
    throw new DiscountError('Discount value must be a valid non-negative integer.');
  }

  const startMs = Date.parse(input.startAt);
  if (!input.startAt || Number.isNaN(startMs)) {
    throw new DiscountError('Enter a valid start date and time.');
  }
  const endAt = input.endAt?.trim() ? input.endAt.trim() : null;
  if (endAt !== null) {
    const endMs = Date.parse(endAt);
    if (Number.isNaN(endMs) || endMs <= startMs) {
      throw new DiscountError('End date and time must be after the start date and time.');
    }
  }

  const bxgy: BuyXGetYConfig = { ...defaultBuyXGetY(), ...(input.bxgy ?? {}) };
  if (input.type === 'buy-x-get-y') {
    if (!Number.isSafeInteger(bxgy.qualifyingQuantity) || bxgy.qualifyingQuantity < 1) {
      throw new DiscountError('Buy X qualifying quantity must be at least 1.');
    }
    if (!Number.isSafeInteger(bxgy.rewardQuantity) || bxgy.rewardQuantity < 1) {
      throw new DiscountError('Get Y reward quantity must be at least 1.');
    }
    if (
      bxgy.rewardType === 'percentage' &&
      (!Number.isSafeInteger(bxgy.rewardPercent) ||
        bxgy.rewardPercent < 1 ||
        bxgy.rewardPercent > 100)
    ) {
      throw new DiscountError('Reward percentage must be between 1% and 100%.');
    }
    if (
      bxgy.maxApplications !== null &&
      (!Number.isSafeInteger(bxgy.maxApplications) || bxgy.maxApplications < 1)
    ) {
      throw new DiscountError(
        'Maximum reward applications must be a positive whole number or blank.',
      );
    }
  }

  const eligibility: DiscountEligibility = {
    ...defaultEligibility(),
    ...(input.eligibility ?? {}),
  };
  if (eligibility.minRequirementType === 'subtotal') {
    if (
      eligibility.minSubtotal === null ||
      !natural(eligibility.minSubtotal) ||
      eligibility.minSubtotal < 1
    ) {
      throw new DiscountError('Enter a positive minimum purchase subtotal in TZS.');
    }
  }
  if (eligibility.minRequirementType === 'quantity') {
    if (
      eligibility.minQuantity === null ||
      !Number.isSafeInteger(eligibility.minQuantity) ||
      eligibility.minQuantity < 1
    ) {
      throw new DiscountError('Enter a minimum item quantity of at least 1.');
    }
  }

  const usageLimits: DiscountUsageLimits = {
    maxTotalUses: input.usageLimits?.maxTotalUses ?? null,
    maxUsesPerCustomer: input.usageLimits?.maxUsesPerCustomer ?? null,
    onePerCustomer: !!input.usageLimits?.onePerCustomer,
  };
  if (
    usageLimits.maxTotalUses !== null &&
    (!Number.isSafeInteger(usageLimits.maxTotalUses) || usageLimits.maxTotalUses < 1)
  ) {
    throw new DiscountError('Maximum total redemptions must be at least 1.');
  }
  if (
    usageLimits.maxUsesPerCustomer !== null &&
    (!Number.isSafeInteger(usageLimits.maxUsesPerCustomer) || usageLimits.maxUsesPerCustomer < 1)
  ) {
    throw new DiscountError('Maximum redemptions per customer must be at least 1.');
  }

  const combinations: DiscountCombinations = {
    productDiscounts: input.combinations?.productDiscounts ?? false,
    orderDiscounts: input.combinations?.orderDiscounts ?? false,
    deliveryDiscounts: input.combinations?.deliveryDiscounts ?? true,
  };

  const state = structuredClone(current);
  const now = new Date().toISOString();
  const existingIdx = input.id ? state.discounts.findIndex(d => d.id === input.id) : -1;
  const prev = existingIdx >= 0 ? state.discounts[existingIdx] : undefined;

  const discount: Discount = {
    id: prev?.id ?? (input.id?.trim() || `disc-${randomUUID().slice(0, 8)}`),
    name,
    title: input.title?.trim() || name,
    code: input.method === 'code' ? code : '',
    description: (input.description ?? '').trim().slice(0, 600),
    method: input.method,
    type: input.type,
    value: input.type === 'free-delivery' || input.type === 'buy-x-get-y' ? 0 : value,
    maxDeliveryFeeCovered:
      input.maxDeliveryFeeCovered !== undefined ? input.maxDeliveryFeeCovered : null,
    bxgy,
    eligibility,
    usageLimits,
    combinations,
    status,
    startAt: new Date(startMs).toISOString(),
    endAt: endAt ? new Date(endAt).toISOString() : null,
    campaignId: input.campaignId?.trim() ?? prev?.campaignId ?? '',
    flashSaleId: input.flashSaleId?.trim() ?? prev?.flashSaleId ?? '',
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };

  if (existingIdx >= 0) state.discounts[existingIdx] = discount;
  else state.discounts.unshift(discount);

  return { state, discount };
}

export function duplicateDiscount(
  current: DiscountsState,
  discountId: string,
): { state: DiscountsState; discount: Discount } {
  const source = current.discounts.find(d => d.id === discountId);
  if (!source) throw new DiscountError('Discount not found.', 404);
  const state = structuredClone(current);
  const now = new Date().toISOString();
  const newCode = source.method === 'code' ? generatePromoCode(source.code.slice(0, 4)) : '';
  const copy: Discount = {
    ...structuredClone(source),
    id: `disc-${randomUUID().slice(0, 8)}`,
    name: `${source.name} (Copy)`,
    code: newCode,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
  };
  state.discounts.unshift(copy);
  return { state, discount: copy };
}

export function setDiscountStatus(
  current: DiscountsState,
  discountId: string,
  status: DiscountRecordStatus,
): { state: DiscountsState; discount: Discount } {
  const state = structuredClone(current);
  const discount = state.discounts.find(d => d.id === discountId);
  if (!discount) throw new DiscountError('Discount not found.', 404);
  discount.status = status;
  discount.updatedAt = new Date().toISOString();
  return { state, discount };
}

export function deleteDraftDiscount(current: DiscountsState, discountId: string): DiscountsState {
  const target = current.discounts.find(d => d.id === discountId);
  if (!target) throw new DiscountError('Discount not found.', 404);
  const hasRedemptions = current.redemptions.some(r => r.discountId === discountId);
  if (hasRedemptions) {
    throw new DiscountError(
      'Cannot delete a discount with historical order redemptions. Archive or disable it instead.',
    );
  }
  if (target.status !== 'draft') {
    throw new DiscountError(
      'Only draft discounts with zero redemptions can be permanently deleted. Archive active or past promotions.',
    );
  }
  const state = structuredClone(current);
  state.discounts = state.discounts.filter(d => d.id !== discountId);
  return state;
}

export function recordOrderDiscountRedemptions(
  current: DiscountsState,
  input: {
    orderId: string;
    orderReference: string;
    customerId?: string;
    customerContactKey: string;
    applied: readonly AppliedOrderDiscountSnapshot[];
  },
): DiscountsState {
  if (!input.applied.length) return current;
  const state = structuredClone(current);
  const now = new Date().toISOString();

  for (const snap of input.applied) {
    // Idempotent per (orderId, discountId) so retries never double-count redemptions
    const existing = state.redemptions.find(
      r => r.orderId === input.orderId && r.discountId === snap.discountId,
    );
    if (existing) {
      if (existing.status === 'voided') {
        existing.status = 'active';
        existing.voidReason = undefined;
        existing.updatedAt = now;
      }
      continue;
    }
    const rec: DiscountRedemption = {
      id: randomUUID(),
      discountId: snap.discountId,
      discountCode: snap.code,
      discountTitle: snap.title,
      orderId: input.orderId,
      orderReference: input.orderReference,
      customerId: input.customerId,
      customerContactKey: input.customerContactKey,
      merchandiseDiscount: snap.merchandiseDiscount,
      deliveryDiscount: snap.deliveryDiscount,
      totalDiscount: snap.merchandiseDiscount + snap.deliveryDiscount,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    state.redemptions.unshift(rec);
  }
  return state;
}

export function voidOrderDiscountRedemptions(
  current: DiscountsState,
  orderId: string,
  reason = 'Order cancelled or voided',
): DiscountsState {
  if (!current.redemptions.some(r => r.orderId === orderId && r.status === 'active'))
    return current;
  const state = structuredClone(current);
  const now = new Date().toISOString();
  for (const r of state.redemptions) {
    if (r.orderId === orderId && r.status === 'active') {
      r.status = 'voided';
      r.voidReason = reason;
      r.updatedAt = now;
    }
  }
  return state;
}

export function exportDiscountsCsv(state: DiscountsState): string {
  const esc = (v: string | number | null | undefined) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    'id',
    'name',
    'code',
    'method',
    'type',
    'value',
    'status',
    'start_at',
    'end_at',
    'redemptions',
    'recorded_discount_tzs',
  ].join(',');
  const rows = state.discounts.map(d => {
    const active = state.redemptions.filter(r => r.discountId === d.id && r.status === 'active');
    const totalVal = active.reduce((s, r) => s + r.totalDiscount, 0);
    return [
      d.id,
      d.name,
      d.code,
      d.method,
      d.type,
      d.value,
      d.status,
      d.startAt,
      d.endAt ?? '',
      active.length,
      totalVal,
    ]
      .map(esc)
      .join(',');
  });
  return [header, ...rows].join('\n');
}
