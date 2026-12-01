import { readMedia } from '../../../../admin/lib/catalogue/repository';
import { uploadedMediaKey } from '../../../../admin/lib/catalogue/validate';
import { readStoreCatalogue, storefrontCatalogueDirectory } from '../../../lib/local-catalogue';

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (process.env.NODE_ENV !== 'development' || !uploadedMediaKey.test(key)) return new Response(null, { status: 404 });
  const data = await readStoreCatalogue();
  const url = `/catalogue-media/${key}`;
  if (!data || !data.products.some(product => product.images.includes(url)) && !data.collections.some(record => record.cover === url) &&
    !data.teams.some(record => record.image === url) && !data.brands.some(record => record.visible && record.image === url)) return new Response(null, { status: 404 });
  return await readMedia(storefrontCatalogueDirectory(), key) ?? new Response(null, { status: 404 });
}
