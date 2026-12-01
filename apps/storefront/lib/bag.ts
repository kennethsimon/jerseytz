import { configuredItem, printSelection, productSelection } from './product-configuration';
import { currency, products, sizes, type Size, type Product } from './catalogue';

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

export const orderLimit = 10;

export function lineTotal(item: BagItem) {
  return configuredTotal(item.unitPrice, item.personalization?.fee ?? 0, item.quantity);
}

export function configuredTotal(unitPrice: number, printingFee: number, quantity: number) {
  return quantity * (unitPrice + printingFee);
}

type OrderAdjustments = { discount?: number; delivery?: number };

export function orderTotals(items: readonly BagItem[], adjustments: OrderAdjustments = {}) {
  let merchandise = 0;
  let personalization = 0;
  let quantity = 0;
  for (const item of items) {
    merchandise += item.unitPrice * item.quantity;
    personalization += (item.personalization?.fee ?? 0) * item.quantity;
    quantity += item.quantity;
  }
  const subtotal = merchandise + personalization;
  const discount = Math.min(subtotal, adjustments.discount ?? 0);
  const delivery = adjustments.delivery;
  // Storefront estimates only. Checkout must recalculate prices and adjustments on the server.
  return { merchandise, personalization, quantity, subtotal, discount, delivery, total: subtotal - discount + (delivery ?? 0) };
}

export function quantityTotal(items: readonly BagItem[]) {
  return items.reduce((total, item) => total + item.quantity, 0);
}

export function variantCapacity(items: readonly BagItem[], item: Pick<BagItem, 'productId' | 'editionId' | 'variantId' | 'inventory'>, replacing?: string) {
  const reserved = items.reduce((sum, line) =>
    line.productId === item.productId && line.editionId === item.editionId && line.variantId === item.variantId &&
    (replacing === undefined || bagItemKey(line) !== replacing) ? sum + line.quantity : sum, 0);
  return Math.max(0, Math.min(orderLimit, item.inventory ?? orderLimit) - reserved);
}

export function updateBag(items: readonly BagItem[], item: BagItem, replacing?: string): BagItem[] | undefined {
  if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > variantCapacity(items, item, replacing)) return;
  if (replacing !== undefined && !items.some(line => bagItemKey(line) === replacing)) return;

  const id = bagItemKey(item);
  const matching = items.find(line => bagItemKey(line) === id && id !== replacing);
  if (matching) {
    return items.filter(line => bagItemKey(line) !== replacing)
      .map(line => line === matching ? { ...item, quantity: line.quantity + item.quantity } : line);
  }

  return replacing === undefined ? [...items, item] : items.map(line => bagItemKey(line) === replacing ? item : line);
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
    (item.image === undefined || (typeof item.image === 'string' && (item.image.startsWith('/images/') || item.image.startsWith('/catalogue-media/')))) &&
    natural(item.quantity) && item.quantity > 0 && natural(item.unitPrice) &&
    (item.inventory === null || natural(item.inventory)) &&
    (print === undefined || (!!print && ['custom', 'player'].includes(print.mode) &&
      typeof print.name === 'string' && typeof print.number === 'string' && natural(print.fee)));
}

const productsById = new Map(products.map(product => [product.id, product]));

export function bagProduct(item: BagItem, catalogue?: readonly Product[]) {
  return catalogue ? catalogue.find(product => product.id === item.productId) : productsById.get(item.productId);
}

export function readBagSnapshot(raw: string | null, catalogue?: readonly Product[]) {
  try {
    const data: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(data)) return { items: [], unavailable: 0 };
    const items: BagItem[] = [];
    let restored = 0;
    for (const stored of data.filter(isBagItem)) {
      const product = bagProduct(stored, catalogue);
      if (!product) continue;
      const selection = productSelection(product, stored.editionId, stored.size);
      const print = stored.personalization;
      const playerIndex = product.personalization?.players?.findIndex(entry => entry.name === print?.name && entry.number === print.number) ?? -1;
      const { printing } = printSelection(product.personalization, print?.mode ?? 'none', print?.name ?? '', print?.number ?? '', playerIndex >= 0 ? String(playerIndex) : '');
      if (print && !printing) continue;
      if (selection.variant?.id !== stored.variantId) continue;
      const image = catalogue && stored.image && !product.images.includes(stored.image)
        ? product.images[0] : stored.image;
      const item = configuredItem(product, stored.editionId, selection, stored.quantity, image, printing);
      if (!item) continue;
      restored += 1;
      // Keep existing selections removable or editable if availability changes.
      // Only new purchases and quantity increases must fit the current capacity.
      const matching = items.find(line => bagItemKey(line) === bagItemKey(item));
      if (matching) matching.quantity += item.quantity;
      else items.push(item);
    }
    return { items, unavailable: data.length - restored };
  } catch {
    return { items: [], unavailable: 0 };
  }
}
