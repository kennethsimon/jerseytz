import type { BagItem, Printing } from './bag';
import type { PersonalizationConfig, Product, ProductPhoto, Size } from './catalogue';
import { productEdition } from './product-details';

export type PrintMode = 'none' | Printing['mode'];

export function productSelection(product: Product, editionId: string, size?: Size) {
  const edition = product.editions?.find(option => option.id === editionId);
  const variants = edition?.variants ?? product.variants;
  const variant = variants.find(option => option.size === size);
  const inventory = variant?.inventory ?? product.inventory;
  const price = variant?.price ?? edition?.price ?? product.price;
  return { edition, variants, variant, inventory, price };
}

export function selectionPhotos(product: Product, edition: ReturnType<typeof productSelection>['edition'], images: ReadonlySet<string>) {
  const cataloguePhotos = product.images.map((src): ProductPhoto => ({ src, view: 'Front' }));
  return [edition?.images, product.gallery, cataloguePhotos]
    .map(group => group?.filter(photo => images.has(photo.src)) ?? [])
    .find(group => group.length) ?? [];
}

export function printSelection(config: PersonalizationConfig | undefined, mode: PrintMode, name: string, number: string, player: string) {
  const allowName = config?.allowName !== false;
  const allowNumber = config?.allowNumber !== false;
  const preset = player ? config?.players?.[Number(player)] : undefined;
  const printName = mode === 'player' ? (preset?.name ?? '') : allowName ? name.trim().replace(/\s+/g, ' ') : '';
  const printNumber = mode === 'player' ? (preset?.number ?? '') : allowNumber ? number.trim() : '';
  const nameOk = !allowName || (!!config && /^[\p{L}\p{M}][\p{L}\p{M} .’'-]*$/u.test(printName) && printName.length <= config.maxNameLength);
  const numberOk = !allowNumber || (!!config && /^\d+$/.test(printNumber) && Number(printNumber) >= config.minNumber && Number(printNumber) <= config.maxNumber);
  const printing = mode !== 'none' && config && (mode === 'player' ? !!preset : (allowName || allowNumber) && nameOk && numberOk)
    ? { mode, name: printName, number: printNumber, fee: config.fee } : undefined;
  return { printing, printName, printNumber };
}

export function configuredItem(
  product: Product, editionId: string, selection: ReturnType<typeof productSelection>,
  quantity: number, image?: string, personalization?: Printing,
): BagItem | undefined {
  const { edition, variant, inventory, price } = selection;
  if (!variant || (product.editions?.length ? !edition : editionId !== 'standard')) return;
  return {
    productId: product.id, variantId: variant.id, slug: product.slug, name: product.name, image,
    size: variant.size, edition: edition?.label ?? productEdition(product), editionId,
    quantity, unitPrice: price, personalization, currency: product.currency, inventory,
  };
}
