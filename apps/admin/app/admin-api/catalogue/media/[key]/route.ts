import { requireAdminPreview } from '../../../../../lib/access';
import { catalogueDirectory, readMedia } from '../../../../../lib/catalogue/repository';
import { storefrontPublic } from '../../../../../lib/catalogue/server';

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  requireAdminPreview('catalogue:read');
  const { key } = await params;
  return await readMedia(catalogueDirectory(process.cwd()), key === 'local' ? new URL(request.url).searchParams.get('asset') ?? '' : key, storefrontPublic())
    ?? new Response(null, { status: 404 });
}
