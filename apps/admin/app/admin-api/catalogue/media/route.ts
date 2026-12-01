import { requireAdminPreview } from '../../../../lib/access';
import { CatalogueError, catalogueDirectory, maxMediaBytes, saveMedia } from '../../../../lib/catalogue/repository';
import { boundedBody } from '../../../../lib/catalogue/request';

export async function POST(request: Request) {
  requireAdminPreview('catalogue:write');
  if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'This write must originate from the admin app.' }, { status: 403 });
  try {
    const key = await saveMedia(catalogueDirectory(process.cwd()), await boundedBody(request, maxMediaBytes));
    return Response.json({ key });
  } catch (error) {
    if (error instanceof CatalogueError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: 'The local image could not be saved.' }, { status: 500 });
  }
}
