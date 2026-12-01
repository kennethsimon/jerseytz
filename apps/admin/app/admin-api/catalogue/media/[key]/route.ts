import { authorizeStaffApi } from '../../../../../lib/api-guard';
import { catalogueDirectory, readMedia } from '../../../../../lib/catalogue/repository';
import { storefrontPublic } from '../../../../../lib/catalogue/server';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const guard = await authorizeStaffApi(['products.read', 'cms.read']);
  if (!guard.ok) return guard.response;

  const { key } = await params;
  return (
    (await readMedia(
      catalogueDirectory(process.cwd()),
      key === 'local' ? (new URL(request.url).searchParams.get('asset') ?? '') : key,
      storefrontPublic(),
    )) ?? new Response(null, { status: 404 })
  );
}
