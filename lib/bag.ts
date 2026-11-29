import { currency, sizes, type Size } from './catalogue';

export type Printing = { mode: 'custom' | 'player'; name: string; number: string; fee: number };
export type BagItem = {
  productId: string; variantId: string; slug: string; name: string;
  image?: string; size: Size; edition: string; editionId: string;
  quantity: number; unitPrice: number; personalization?: Printing; currency: typeof currency;
  inventory: number | null;
};

export function bagItemKey(item: BagItem) {
  const print = item.personalization;
  return JSON.stringify([item.productId, item.editionId, item.variantId, print?.mode, print?.name, print?.number]);
}

export function lineTotal(item: BagItem) {
  return item.quantity * (item.unitPrice + (item.personalization?.fee ?? 0));
}

export function subtotal(items: readonly BagItem[]) {
  return items.reduce((total, item) => total + lineTotal(item), 0);
}

export function quantityTotal(items: readonly BagItem[]) {
  return items.reduce((total, item) => total + item.quantity, 0);
}

function natural(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isBagItem(value: unknown): value is BagItem {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Partial<BagItem>;
  const print = item.personalization;
  return [item.productId, item.variantId, item.slug, item.name, item.edition, item.editionId].every(field => typeof field === 'string') &&
    !!item.size && sizes.includes(item.size) && item.currency === currency &&
    (item.image === undefined || (typeof item.image === 'string' && item.image.startsWith('/images/'))) &&
    natural(item.quantity) && item.quantity > 0 && natural(item.unitPrice) &&
    (item.inventory === null || natural(item.inventory)) &&
    (print === undefined || (!!print && ['custom', 'player'].includes(print.mode) &&
      typeof print.name === 'string' && typeof print.number === 'string' && natural(print.fee)));
}

export function readBag(raw: string | null): BagItem[] {
  try {
    const data: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(data) ? data.filter(isBagItem) : [];
  } catch {
    return [];
  }
}
