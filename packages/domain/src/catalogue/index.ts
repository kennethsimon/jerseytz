import type { Product, Size } from '@jerseytz/contracts';

export function productSelection(product: Product, editionId: string, size?: Size) {
  const edition = product.editions?.find(option => option.id === editionId);
  const variants = edition?.variants ?? product.variants;
  const variant = variants.find(option => option.size === size);
  const inventory = variant?.inventory ?? product.inventory;
  const price = variant?.price ?? edition?.price ?? product.price;
  return { edition, variants, variant, inventory, price };
}

export function mediaUrl(media: { key: string }): string {
  return media.key.startsWith('/') ? media.key : `/catalogue-media/${media.key}`;
}

/**
 * Serializes structured data safely for inline `<script type="application/ld+json">` tags.
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 so user/admin strings containing `</script>`
 * or HTML comments cannot break out of the script element while preserving valid JSON.
 */
export function serializeSafeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
