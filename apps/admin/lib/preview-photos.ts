import 'server-only';
import { join } from 'node:path';

export function previewPhotoPath(productId: string) {
  return join(process.cwd(), '.preview', 'products', `${productId}.webp`);
}
