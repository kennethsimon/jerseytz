import { readFile } from 'node:fs/promises';
import { notFound } from 'next/navigation';
import { requireAdminPreview } from '../../../../../lib/access';
import { fixtureCatalogue } from '../../../../../lib/fixture-catalogue';
import { previewPhotoPath } from '../../../../../lib/preview-photos';

export async function GET(_request: Request, { params }: { params: Promise<{ product: string }> }) {
  requireAdminPreview('dashboard:read');
  const { product } = await params;
  if (!fixtureCatalogue.some(entry => entry.id === product)) notFound();
  try {
    const photo = await readFile(previewPhotoPath(product));
    return new Response(new Uint8Array(photo), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'no-store' } });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') notFound();
    throw error;
  }
}
