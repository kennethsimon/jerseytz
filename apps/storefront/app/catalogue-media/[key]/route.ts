import { readMedia, uploadedMediaKey } from '@jerseytz/dev-persistence';
import { storefrontCatalogueDirectory } from '../../../lib/local-catalogue';

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (process.env.NODE_ENV !== 'development' || !uploadedMediaKey.test(key)) {
    return new Response(null, { status: 404 });
  }
  return (
    (await readMedia(storefrontCatalogueDirectory(), key)) ?? new Response(null, { status: 404 })
  );
}
